import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { type Prisma, PrismaService } from '@vitrio/server-prisma';
import {
  type GenerateReportJob,
  monthlyReportMailJobId,
  type MonthlyReportMailJob,
  NOTIFICATION_JOBS,
  QUEUES,
} from '@vitrio/server-queues';
import { sitePlan } from '@vitrio/site-schema';
import { type AdviceAction, hasFeature, parseAdviceAction } from '@vitrio/shared-types';
import type { Queue } from 'bullmq';
import { AiUnavailableError, type CopyMessage, CopyWriter } from '../ai/copy-writer';
import { collectReportData, type ReportData } from './report-data';
import { REPORT_SYSTEM_PROMPT, reportCorrectionPrompt, reportUserPrompt } from './report-prompts';
import { ruleReport } from './report-rules';
import { checkReport, type ReportOutput, reportOutputSchema } from './report-schema';

/** Appels au modèle par rapport : un premier, puis deux corrections au plus. */
const MAX_CALLS = 3;

export const WORKER_BILLING_ENABLED = Symbol('WORKER_BILLING_ENABLED');

/**
 * Rapport mensuel d'un site (formules avec conseils IA) : agrégats anonymes du mois, rédaction
 * par Claude (sortie JSON validée, corrigée au besoin), sinon rapport par règles. Enregistre
 * `MonthlyReport` et ses 3 conseils, puis demande l'e-mail. Un rapport par site et par mois.
 */
@Injectable()
export class MonthlyReportService {
  private readonly logger = new Logger(MonthlyReportService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly writer: CopyWriter,
    @Inject(WORKER_BILLING_ENABLED) private readonly billingEnabled: boolean,
    @InjectQueue(QUEUES.notifications)
    private readonly notifications: Queue<MonthlyReportMailJob>,
  ) {}

  /** Sites qui reçoivent un rapport : en ligne, formule avec conseils IA. */
  async eligibleSiteIds(): Promise<string[]> {
    const sites = await this.prisma.site.findMany({
      where: { status: 'ACTIVE' },
      select: {
        id: true,
        onboarding: true,
        subscription: { select: { plan: true, status: true } },
      },
    });
    return sites
      .filter((site) => hasFeature(sitePlan(site, this.billingEnabled), 'advice'))
      .map((site) => site.id);
  }

  /**
   * `finalAttempt` : dernière tentative du job. Une panne passagère du modèle relance le job ;
   * à la dernière, le rapport est fait par règles (il doit partir le 1er du mois).
   */
  async generate({ siteId, month, force }: GenerateReportJob, finalAttempt = true): Promise<void> {
    const site = await this.prisma.site.findUnique({
      where: { id: siteId },
      select: {
        status: true,
        onboarding: true,
        subscription: { select: { plan: true, status: true } },
        publishedContent: { select: { data: true } },
        notificationSettings: { select: { monthlyReport: true } },
      },
    });
    if (
      !site ||
      site.status !== 'ACTIVE' ||
      !hasFeature(sitePlan(site, this.billingEnabled), 'advice')
    ) {
      this.logger.log(`Rapport de ${month} ignoré pour le site ${siteId} (formule ou statut).`);
      return;
    }
    const monthDate = new Date(`${month}T00:00:00Z`);
    const existing = await this.prisma.monthlyReport.findUnique({
      where: { siteId_month: { siteId, month: monthDate } },
      select: { id: true, sentAt: true },
    });
    if (existing && !force) return;

    const [data, keyed, unanswered] = await Promise.all([
      collectReportData(this.prisma, siteId, month),
      this.prisma.advice.findMany({
        where: {
          siteId,
          // Rapport remplacé (lancement à la main) : ses conseils à faire peuvent revenir. Un
          // `NOT` sur `reportId` écarterait aussi les conseils sans rapport (NULL en SQL).
          ...(existing
            ? {
                OR: [
                  { reportId: null },
                  { reportId: { not: existing.id } },
                  { status: { not: 'TODO' } },
                ],
              }
            : {}),
        },
        select: { key: true, status: true, action: true },
      }),
      this.prisma.review.findFirst({
        where: { siteId, reply: null },
        orderBy: { publishedAt: 'desc' },
        select: { id: true },
      }),
    ]);
    const existingKeys = new Set(keyed.flatMap((advice) => (advice.key ? [advice.key] : [])));
    const pendingActions = keyed.flatMap((advice) => {
      const action = advice.status === 'TODO' ? parseAdviceAction(advice.action) : null;
      return action ? [action] : [];
    });
    const ruleContext = {
      data,
      monthKey: month.slice(0, 7),
      existingKeys,
      latestUnansweredReviewId: unanswered?.id ?? null,
      siteText: JSON.stringify(site.publishedContent?.data ?? {}),
      pendingActions,
    };

    const written = await this.write(siteId, data, existingKeys, pendingActions, finalAttempt);
    const report = written?.report ?? ruleReport(ruleContext);
    const model = written ? this.writer.modelFor('report') : null;

    const reportId = await this.prisma.$transaction(async (tx) => {
      // Un rapport à la fois par site (deux lancements simultanés) : verrou, puis relecture.
      await tx.$queryRaw`SELECT 1 FROM "Site" WHERE "id" = ${siteId}::uuid FOR UPDATE`;
      const current = await tx.monthlyReport.findUnique({
        where: { siteId_month: { siteId, month: monthDate } },
        select: { id: true },
      });
      if (current?.id !== existing?.id) return null;
      // Conseils déjà traités (appliqués, ignorés) du rapport remplacé : gardés et rattachés
      // au nouveau rapport ; ceux encore à faire sont remplacés.
      let kept: string[] = [];
      if (existing) {
        await tx.advice.deleteMany({ where: { siteId, reportId: existing.id, status: 'TODO' } });
        kept = (
          await tx.advice.findMany({
            where: { siteId, reportId: existing.id },
            select: { id: true },
          })
        ).map((advice) => advice.id);
        await tx.advice.updateMany({
          where: { siteId, id: { in: kept } },
          data: { reportId: null },
        });
        await tx.monthlyReport.delete({ where: { id: existing.id } });
      }
      const created = await tx.monthlyReport.create({
        data: {
          siteId,
          month: monthDate,
          headline: report.headline,
          summary: report.summary,
          highlights: report.highlights,
          metrics: data.metrics as unknown as Prisma.InputJsonValue,
          model,
          // Rapport déjà envoyé puis refait à la main : jamais renvoyé.
          sentAt: existing?.sentAt ?? null,
        },
        select: { id: true },
      });
      if (kept.length) {
        await tx.advice.updateMany({
          where: { siteId, id: { in: kept } },
          data: { reportId: created.id },
        });
      }
      const stored = await tx.advice.createMany({
        data: report.advices.map((advice) => ({
          siteId,
          reportId: created.id,
          key: advice.key,
          title: advice.title,
          body: advice.body,
          expectedEffect: advice.expectedEffect,
          impact: advice.impact,
          action: (advice.action ?? undefined) as Prisma.InputJsonValue | undefined,
        })),
        // Clé déjà prise entre-temps (détection hebdomadaire) : ce conseil n'est pas répété.
        skipDuplicates: true,
      });
      if (stored.count < report.advices.length) {
        this.logger.warn(
          `Rapport de ${month} du site ${siteId} : ${report.advices.length - stored.count} conseil(s) déjà proposé(s), non repris.`,
        );
      }
      return created.id;
    });
    if (!reportId) {
      this.logger.warn(`Rapport de ${month} du site ${siteId} déjà refait entre-temps : ignoré.`);
      return;
    }
    this.logger.log(
      `Rapport de ${month} créé pour le site ${siteId} (${model ?? 'règles'}, ${report.advices.length} conseils).`,
    );

    // Une seule fois : un rapport déjà envoyé puis régénéré à la main n'est pas renvoyé.
    if (site.notificationSettings?.monthlyReport !== false && !existing?.sentAt) {
      await this.notifications.add(
        NOTIFICATION_JOBS.monthlyReport,
        { siteId, reportId },
        { jobId: monthlyReportMailJobId(reportId) },
      );
    }
  }

  /** Rédaction par le modèle ; `null` : IA indisponible, refus ou réponses invalides. */
  private async write(
    siteId: string,
    data: ReportData,
    existingKeys: ReadonlySet<string>,
    pendingActions: readonly AdviceAction[],
    finalAttempt: boolean,
  ): Promise<{ report: ReportOutput } | null> {
    const messages: CopyMessage[] = [
      { role: 'user', content: reportUserPrompt(data, [...existingKeys], pendingActions) },
    ];
    let inputTokens = 0;
    let outputTokens = 0;
    try {
      for (let call = 0; call < MAX_CALLS; call++) {
        const reply = await this.writer.write({
          task: 'report',
          system: REPORT_SYSTEM_PROMPT,
          messages,
          schema: reportOutputSchema,
          // Réponse d'environ 2 500 tokens, plus la réflexion du modèle.
          maxTokens: 6_000,
        });
        inputTokens += reply.inputTokens;
        outputTokens += reply.outputTokens;
        if (reply.refused) {
          this.logger.warn(`Rapport du site ${siteId} refusé par le modèle : rapport par règles.`);
          return null;
        }
        const result = checkReport(reply.text, {
          sections: data.sections,
          unansweredReviews: data.reviews.unanswered,
          existingKeys,
          pendingActions,
        });
        if (result.ok) return { report: result.report };
        messages.push(
          { role: 'assistant', content: reply.text },
          { role: 'user', content: reportCorrectionPrompt(result.errors) },
        );
      }
      this.logger.warn(`Rapport du site ${siteId} invalide après ${MAX_CALLS} appels : règles.`);
      return null;
    } catch (error) {
      if (error instanceof AiUnavailableError) return null;
      if (!finalAttempt) throw error;
      this.logger.error(`Rédaction du rapport du site ${siteId} impossible : ${String(error)}`);
      return null;
    } finally {
      if (inputTokens) {
        this.logger.log(
          `Rapport du site ${siteId} : ${inputTokens} tokens en entrée, ${outputTokens} en sortie.`,
        );
      }
    }
  }
}
