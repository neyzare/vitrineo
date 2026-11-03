import { DeleteObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '@weboria/server-prisma';
import { DATA_EXPORT_TTL_DAYS, type ExportDataJob } from '@weboria/server-queues';
import { STORAGE_KEYS } from '@weboria/server-storage';
import { formatCsvDateTime, formatCsvEuros, leadsToCsv, dayOf, toCsv } from '@weboria/shared-types';
import { strToU8, zipSync } from 'fflate';
import type { WorkerEnv } from '../config/env';
import { WORKER_STORAGE, type WorkerStorage } from '../media/media-processing.service';
import { MailerService } from '../notifications/mailer.service';
import { dataExportFailedMail, dataExportReadyMail } from './privacy-emails';

const DAY_MS = 86_400_000;

const README = `Export de vos données Weboria
============================

Tous les fichiers CSV s'ouvrent dans Excel ou LibreOffice (séparateur « ; », UTF-8).
Les fichiers JSON contiennent les mêmes données, complètes, pour une reprise par un autre outil.

- compte.json : votre site, ses accès et vos préférences.
- prospects.csv / prospects.json : vos demandes et leur historique.
- rendez-vous.csv / rendez-vous.json : les rendez-vous réservés en ligne sur votre site.
- statistiques-quotidiennes.csv : visites, appels et demandes, jour par jour (anonymes).
- recherches-google.csv : recherches Google qui ont affiché votre site (Search Console).
- contenu-site.json : toutes les versions des textes de votre site.
- photos.json : adresses de vos photos.
- domaines.json : vos noms de domaine.
- abonnement.json / factures.csv : votre abonnement et vos factures.
- rapports.json, conseils.json, avis-google.json : rapports mensuels, conseils et avis.
`;

/** Archive produite : fichiers et taille, pour les tests. */
export interface BuiltExport {
  files: Record<string, Uint8Array>;
  archive: Uint8Array;
}

/**
 * Export RGPD complet d'un site : archive ZIP de CSV et JSON, déposée dans le stockage privé
 * et téléchargeable depuis l'écran Paramètres pendant `DATA_EXPORT_TTL_DAYS` jours. Chaque
 * requête filtre sur le `siteId` du job, toujours relu avec l'identifiant de l'export.
 * Jamais exportés : jetons des intégrations, empreintes de mots de passe et sessions.
 */
@Injectable()
export class DataExportService {
  private readonly logger = new Logger(DataExportService.name);
  private readonly appUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailer: MailerService,
    @Inject(WORKER_STORAGE) private readonly storage: WorkerStorage | null,
    config: ConfigService<WorkerEnv, true>,
  ) {
    this.appUrl = config.get('APP_URL', { infer: true });
  }

  /**
   * Rejouable : un export déjà prêt (l'e-mail avait échoué) ne renvoie que l'e-mail. Au
   * dernier essai raté, l'export passe en échec et le demandeur est prévenu.
   */
  async run(job: ExportDataJob, finalAttempt: boolean, now = new Date()): Promise<void> {
    const row = await this.prisma.dataExport.findFirst({
      where: { id: job.exportId, siteId: job.siteId },
      select: { status: true, expiresAt: true },
    });
    if (!row) return;
    if (row.status === 'READY' && row.expiresAt && row.expiresAt > now) {
      await this.notify(job, row.expiresAt);
      return;
    }
    if (row.status !== 'PENDING') return;
    // Suppression du compte demandée entre-temps : plus rien à exporter.
    if (!(await this.siteOpen(job.siteId))) {
      await this.prisma.dataExport.updateMany({
        where: { id: job.exportId, siteId: job.siteId, status: 'PENDING' },
        data: { status: 'FAILED', finishedAt: now, error: 'Site fermé avant la fin de l’export.' },
      });
      return;
    }

    try {
      if (!this.storage) throw new Error('Stockage S3 non configuré.');
      const { archive } = await this.build(job.siteId, now);
      const bucket = this.storage.config.bucket;
      const key = STORAGE_KEYS.dataExport(job.siteId, job.exportId);
      await this.storage.s3.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: archive,
          ContentType: 'application/zip',
        }),
      );
      // Course avec une suppression : son effacement des fichiers a pu passer avant ce dépôt.
      if (!(await this.siteOpen(job.siteId))) {
        await this.storage.s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
        return;
      }
      const expiresAt = new Date(now.getTime() + DATA_EXPORT_TTL_DAYS * DAY_MS);
      await this.prisma.dataExport.updateMany({
        where: { id: job.exportId, siteId: job.siteId, status: 'PENDING' },
        data: { status: 'READY', size: archive.byteLength, finishedAt: now, expiresAt },
      });
      this.logger.log(`Export ${job.exportId} prêt (${archive.byteLength} octets)`);
      await this.notify(job, expiresAt);
    } catch (error) {
      if (finalAttempt) {
        await this.prisma.dataExport.updateMany({
          where: { id: job.exportId, siteId: job.siteId, status: 'PENDING' },
          data: { status: 'FAILED', finishedAt: now, error: String(error).slice(0, 500) },
        });
        await this.notify(job, null).catch((mailError: unknown) =>
          this.logger.error(`E-mail d'échec de l'export ${job.exportId} : ${String(mailError)}`),
        );
      }
      throw error;
    }
  }

  /** Rassemble les données du site et les compresse. */
  async build(siteId: string, now = new Date()): Promise<BuiltExport> {
    const [
      site,
      leads,
      stats,
      queries,
      contents,
      media,
      reports,
      advices,
      reviews,
      invoices,
      appointments,
    ] = await Promise.all([
      this.prisma.site.findUniqueOrThrow({
        where: { id: siteId },
        select: {
          name: true,
          slug: true,
          trade: true,
          status: true,
          style: true,
          font: true,
          primaryColor: true,
          leadRetentionMonths: true,
          onboarding: true,
          createdAt: true,
          members: {
            select: {
              role: true,
              createdAt: true,
              user: { select: { firstName: true, lastName: true, email: true, phone: true } },
            },
          },
          notificationSettings: { omit: { siteId: true } },
          appointmentSettings: { omit: { siteId: true } },
          domains: {
            select: {
              hostname: true,
              type: true,
              status: true,
              isPrimary: true,
              managedByWeboria: true,
              registeredAt: true,
              expiresAt: true,
              createdAt: true,
            },
          },
          subscription: {
            select: {
              plan: true,
              interval: true,
              status: true,
              currentPeriodStart: true,
              currentPeriodEnd: true,
              cancelAtPeriodEnd: true,
              canceledAt: true,
              createdAt: true,
            },
          },
          integrations: {
            // Jamais les jetons chiffrés.
            select: { provider: true, status: true, accountEmail: true, lastSyncedAt: true },
          },
        },
      }),
      this.prisma.lead.findMany({
        where: { siteId },
        orderBy: { receivedAt: 'asc' },
        omit: { siteId: true },
        include: {
          events: {
            where: { siteId },
            orderBy: { occurredAt: 'asc' },
            select: { type: true, data: true, occurredAt: true },
          },
        },
      }),
      this.prisma.dailyStat.findMany({ where: { siteId }, orderBy: { date: 'asc' } }),
      this.prisma.searchQueryStat.findMany({
        where: { siteId },
        orderBy: [{ date: 'asc' }, { query: 'asc' }],
      }),
      this.prisma.siteContent.findMany({
        where: { siteId },
        orderBy: { version: 'asc' },
        select: {
          version: true,
          status: true,
          data: true,
          primaryColor: true,
          style: true,
          font: true,
          publishedAt: true,
          createdAt: true,
        },
      }),
      this.prisma.media.findMany({
        where: { siteId, status: 'READY' },
        orderBy: { createdAt: 'asc' },
        select: { url: true, width: true, height: true, createdAt: true },
      }),
      this.prisma.monthlyReport.findMany({
        where: { siteId },
        orderBy: { month: 'asc' },
        select: {
          month: true,
          headline: true,
          summary: true,
          highlights: true,
          metrics: true,
          sentAt: true,
        },
      }),
      this.prisma.advice.findMany({
        where: { siteId },
        orderBy: { createdAt: 'asc' },
        select: {
          title: true,
          body: true,
          expectedEffect: true,
          impact: true,
          status: true,
          createdAt: true,
          resolvedAt: true,
        },
      }),
      this.prisma.review.findMany({
        where: { siteId },
        orderBy: { publishedAt: 'asc' },
        select: {
          authorName: true,
          rating: true,
          comment: true,
          publishedAt: true,
          reply: true,
          repliedAt: true,
        },
      }),
      this.prisma.invoice.findMany({
        where: { siteId },
        orderBy: { issuedAt: 'asc' },
        select: {
          number: true,
          status: true,
          amountExclTaxCents: true,
          taxCents: true,
          amountInclTaxCents: true,
          issuedAt: true,
          paidAt: true,
          pdfUrl: true,
        },
      }),
      this.prisma.appointment.findMany({
        where: { siteId },
        orderBy: { startsAt: 'asc' },
        select: {
          service: true,
          startsAt: true,
          endsAt: true,
          status: true,
          cancelledBy: true,
          cancelledAt: true,
          createdAt: true,
          lead: { select: { name: true, phone: true, email: true } },
        },
      }),
    ]);

    const {
      members,
      notificationSettings,
      appointmentSettings,
      domains,
      subscription,
      integrations,
      ...siteInfo
    } = site;
    const json = (value: unknown) => strToU8(`${JSON.stringify(value, null, 2)}\n`);
    const files: Record<string, Uint8Array> = {
      'LISEZ-MOI.txt': strToU8(README),
      'compte.json': json({
        exportedAt: now.toISOString(),
        site: siteInfo,
        members: members.map(({ user, ...member }) => ({ ...user, ...member })),
        notifications: notificationSettings,
        appointments: appointmentSettings,
        integrations,
      }),
      'prospects.csv': strToU8(leadsToCsv(leads)),
      'prospects.json': json(leads),
      'rendez-vous.csv': strToU8(
        toCsv(
          ['Début', 'Fin', 'Prestation', 'Statut', 'Annulé par', 'Client', 'Téléphone', 'E-mail'],
          appointments.map((row) => [
            row.startsAt.toISOString(),
            row.endsAt.toISOString(),
            row.service,
            row.status === 'CONFIRMED' ? 'Confirmé' : 'Annulé',
            row.cancelledBy === 'CUSTOMER' ? 'Client' : row.cancelledBy === 'OWNER' ? 'Vous' : '',
            row.lead.name,
            row.lead.phone ?? '',
            row.lead.email ?? '',
          ]),
        ),
      ),
      'rendez-vous.json': json(appointments),
      'statistiques-quotidiennes.csv': strToU8(
        toCsv(
          ['Jour', 'Visites', 'Pages vues', 'Appels', 'E-mails', 'Formulaires', 'Demandes'],
          stats.map((row) => [
            dayOf(row.date),
            String(row.visits),
            String(row.pageViews),
            String(row.callClicks),
            String(row.emailClicks),
            String(row.formSubmits),
            String(row.leads),
          ]),
        ),
      ),
      'recherches-google.csv': strToU8(
        toCsv(
          ['Jour', 'Recherche', 'Affichages', 'Clics', 'Position moyenne'],
          queries.map((row) => [
            dayOf(row.date),
            row.query,
            String(row.impressions),
            String(row.clicks),
            row.position.toFixed(1).replace('.', ','),
          ]),
        ),
      ),
      'contenu-site.json': json(contents),
      'photos.json': json(media),
      'domaines.json': json(domains),
      'abonnement.json': json(subscription),
      'factures.csv': strToU8(
        toCsv(
          [
            'Numéro',
            'Émise le',
            'Statut',
            'Montant HT (€)',
            'TVA (€)',
            'Montant TTC (€)',
            'Payée le',
            'PDF',
          ],
          invoices.map((row) => [
            row.number ?? '',
            formatCsvDateTime(row.issuedAt),
            row.status,
            formatCsvEuros(row.amountExclTaxCents),
            formatCsvEuros(row.taxCents),
            formatCsvEuros(row.amountInclTaxCents),
            row.paidAt ? formatCsvDateTime(row.paidAt) : '',
            row.pdfUrl ?? '',
          ]),
        ),
      ),
      'rapports.json': json(reports),
      'conseils.json': json(advices),
      'avis-google.json': json(reviews),
    };
    const archive = zipSync(files, { level: 6, mtime: now });
    return { files, archive };
  }

  private async siteOpen(siteId: string): Promise<boolean> {
    const site = await this.prisma.site.findFirst({
      where: { id: siteId, status: { not: 'CLOSED' } },
      select: { id: true },
    });
    return site !== null;
  }

  /** E-mail au demandeur, s'il est toujours propriétaire du site. */
  private async notify(job: ExportDataJob, expiresAt: Date | null): Promise<void> {
    const row = await this.prisma.dataExport.findFirst({
      where: { id: job.exportId, siteId: job.siteId },
      select: {
        site: { select: { name: true } },
        requestedBy: {
          select: { email: true, memberships: { where: { siteId: job.siteId, role: 'OWNER' } } },
        },
      },
    });
    const to = row?.requestedBy?.memberships.length ? row.requestedBy.email : null;
    if (!row || !to) return;
    const context = { to, appUrl: this.appUrl, siteName: row.site.name };
    await this.mailer.send(
      expiresAt ? dataExportReadyMail({ ...context, expiresAt }) : dataExportFailedMail(context),
    );
  }
}
