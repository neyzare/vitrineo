import { Injectable, Logger } from '@nestjs/common';
import { Prisma, PrismaService } from '@vitrio/server-prisma';
import type { GenerateCopyJob } from '@vitrio/server-queues';
import {
  type AiCopy,
  type AiCopyInput,
  aiCopyInputSchema,
  aiCopySchema,
  compositionSchema,
  composableSections,
  compositionIssues,
  requiredCopySections,
} from '@vitrio/site-schema';
import { z } from 'zod';
import { inventedClaims, styleIssues } from './copy-quality';
import { AiUnavailableError, type CopyMessage, CopyWriter } from './copy-writer';
import {
  correctionPrompt,
  reviewStablePrompt,
  reviewUserPrompt,
  stablePrompt,
  tradePrompt,
  userPrompt,
} from './prompts';

/**
 * Appels au modèle par génération, relecture comprise : soit rédaction, relecture, reprise ;
 * soit, si la première réponse est invalide, rédaction puis 2 nouvelles tentatives.
 */
export const MAX_CALLS = 3;

/** Coordonnées dans un texte rédigé : interdites (ajoutées par le site, jamais par l'IA). */
export const CONTACT_PATTERN = /https?:\/\/|www\.|@|\b0[1-9](?:[ .-]?\d{2}){4}\b|\+33/i;

/**
 * Longueur maximale d'une rédaction complète, en tokens : environ 5 000 pour les textes, les
 * sections et la composition, le reste pour la réflexion du modèle (comptée dans la limite).
 */
const MAX_TOKENS = 12_000;

/** Remarques du relecteur : au plus 6 transmises au rédacteur. */
const MAX_REVIEW_ISSUES = 6;
const REVIEW_MAX_TOKENS = 6_000;
const reviewSchema = z.object({ issues: z.array(z.string()) });

/**
 * `acceptable` : la copie est publiable malgré les erreurs (composition incohérente, retirée :
 * celle par défaut du métier s'appliquera ; ou défauts de style). Elle relance le modèle, mais
 * est gardée si le dernier appel n'a pas mieux fait. Sans `acceptable`, l'erreur est bloquante.
 */
/** Cumulé sur les tentatives du job : appels, tokens (cache compris), coût, dernier modèle. */
type Usage = {
  attempts: number;
  inputTokens: number;
  outputTokens: number;
  costMicroUsd: number;
  model?: string;
};

type CheckResult = { ok: true; copy: AiCopy } | { ok: false; errors: string; acceptable?: AiCopy };

/**
 * Rédaction des textes d'un site (file `ai`) : appelle le modèle, valide strictement la
 * réponse, relance avec les erreurs, et journalise tokens et coût dans `AiGeneration`.
 * N'écrit que la génération : le contenu du site est construit par l'API.
 */
@Injectable()
export class AiCopyService {
  private readonly logger = new Logger(AiCopyService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly writer: CopyWriter,
  ) {}

  async generate({ siteId, generationId }: GenerateCopyJob): Promise<void> {
    const generation = await this.prisma.aiGeneration.findUnique({
      where: { id_siteId: { id: generationId, siteId } },
      select: {
        status: true,
        input: true,
        attempts: true,
        inputTokens: true,
        outputTokens: true,
        costMicroUsd: true,
      },
    });
    // Idempotent : un job rejoué après la fin ne rappelle pas le modèle.
    if (!generation || generation.status === 'SUCCEEDED' || generation.status === 'FAILED') return;

    const parsedInput = aiCopyInputSchema.safeParse(generation.input);
    if (!parsedInput.success) {
      await this.markFailed(siteId, generationId, 'Réponses illisibles.');
      return;
    }
    const input = parsedInput.data;
    await this.prisma.aiGeneration.updateMany({
      where: { id: generationId, siteId, status: { in: ['QUEUED', 'RUNNING'] } },
      data: { status: 'RUNNING', startedAt: new Date(), model: this.writer.modelFor('site') },
    });

    // Cumulés sur les tentatives du job (un job rejoué après une panne garde les premiers appels).
    const usage: Usage = {
      attempts: generation.attempts,
      inputTokens: generation.inputTokens,
      outputTokens: generation.outputTokens,
      costMicroUsd: generation.costMicroUsd,
    };
    // Partie stable (règles, exemples) mise en cache par l'API, puis partie propre au site.
    const cachedSystem = stablePrompt();
    const system = tradePrompt(input);
    const messages: CopyMessage[] = [{ role: 'user', content: userPrompt(input) }];
    let lastErrors = '';
    /** Dernière copie publiable : gardée si la suite (reprise) échoue. */
    let best: AiCopy | undefined;

    for (let left = MAX_CALLS - 1; left >= 0; left--) {
      let reply;
      try {
        reply = await this.writer.write({
          task: 'site',
          cachedSystem,
          system,
          messages,
          maxTokens: MAX_TOKENS,
        });
      } catch (error) {
        if (best) {
          this.logger.warn(`Génération ${generationId} : reprise impossible, copie gardée.`);
          await this.succeed(siteId, generationId, usage, best);
          return;
        }
        if (error instanceof AiUnavailableError) {
          await this.markFailed(siteId, generationId, error.message);
          return;
        }
        // Panne du modèle ou du réseau : le job est rejoué par BullMQ (2 tentatives au plus).
        await this.saveUsage(siteId, generationId, usage);
        throw error;
      }
      usage.attempts += 1;
      usage.inputTokens += reply.inputTokens;
      usage.outputTokens += reply.outputTokens;
      usage.costMicroUsd += reply.costMicroUsd;
      // Modèle qui a réellement répondu (celui de secours après une panne).
      usage.model = reply.model;
      if (reply.refused) {
        if (best) break;
        await this.saveUsage(siteId, generationId, usage);
        await this.markFailed(siteId, generationId, 'Rédaction refusée par le modèle.');
        this.logCost(generationId, usage);
        return;
      }

      const result = checkCopy(reply.text, input);
      const copy = result.ok ? result.copy : result.acceptable;
      const issues = result.ok ? [] : [result.errors];
      if (copy) {
        // Une reprise dont la composition est incohérente garde celle de la version précédente.
        best = { ...copy, composition: copy.composition ?? best?.composition };
        // Relecture de la première réponse seulement : il reste alors un appel pour la reprise.
        if (left === MAX_CALLS - 1 && this.writer.modelFor('siteReview')) {
          left -= 1;
          issues.push(...(await this.review(input, copy, usage)));
        }
        if (!issues.length) {
          await this.succeed(siteId, generationId, usage, best);
          return;
        }
      }
      lastErrors = issues.join('\n');
      messages.push(
        { role: 'assistant', content: reply.text },
        { role: 'user', content: correctionPrompt(lastErrors) },
      );
    }

    if (best) {
      // Rien de bloquant, mais des défauts restent (style, ou composition incohérente,
      // remplacée par celle du métier) : la copie est gardée, jamais d'échec pour cela.
      this.logger.warn(`Génération ${generationId} : gardée avec défauts (${lastErrors}).`);
      await this.succeed(siteId, generationId, usage, best);
      return;
    }
    await this.saveUsage(siteId, generationId, usage);
    await this.markFailed(siteId, generationId, `Réponse invalide : ${lastErrors}`.slice(0, 1_000));
    this.logCost(generationId, usage);
  }

  /**
   * Relecture par un second appel au modèle : ses remarques, ou aucune. Facultative : une panne,
   * un refus ou une réponse illisible n'empêche jamais de garder la copie.
   */
  private async review(input: AiCopyInput, copy: AiCopy, usage: Usage): Promise<string[]> {
    try {
      const reply = await this.writer.write({
        task: 'siteReview',
        cachedSystem: reviewStablePrompt(),
        system: tradePrompt(input),
        messages: [{ role: 'user', content: reviewUserPrompt(input, copy) }],
        schema: reviewSchema,
        maxTokens: REVIEW_MAX_TOKENS,
      });
      usage.attempts += 1;
      usage.inputTokens += reply.inputTokens;
      usage.outputTokens += reply.outputTokens;
      usage.costMicroUsd += reply.costMicroUsd;
      if (reply.refused) return [];
      return reviewSchema.parse(JSON.parse(reply.text)).issues.slice(0, MAX_REVIEW_ISSUES);
    } catch (error) {
      this.logger.warn(`Relecture ignorée : ${error instanceof Error ? error.message : error}`);
      return [];
    }
  }

  /**
   * Copie validée enregistrée, seulement si la génération est toujours en cours : une
   * génération expirée par l'API (remplacée depuis) ne redevient pas un succès.
   */
  private async succeed(
    siteId: string,
    generationId: string,
    usage: Usage,
    copy: AiCopy,
  ): Promise<void> {
    await this.prisma.aiGeneration.updateMany({
      where: { id: generationId, siteId, status: 'RUNNING' },
      data: {
        ...this.usageData(usage),
        status: 'SUCCEEDED',
        output: copy as Prisma.InputJsonValue,
        error: null,
        finishedAt: new Date(),
      },
    });
    this.logCost(generationId, usage);
  }

  /** Tentatives du job épuisées (panne durable) : l'onboarding passe aux textes par défaut. */
  async markFailed(siteId: string, generationId: string, error: string): Promise<void> {
    await this.prisma.aiGeneration.updateMany({
      where: { id: generationId, siteId, status: { in: ['QUEUED', 'RUNNING'] } },
      data: { status: 'FAILED', error, finishedAt: new Date() },
    });
  }

  private async saveUsage(siteId: string, generationId: string, usage: Usage): Promise<void> {
    await this.prisma.aiGeneration.updateMany({
      where: { id: generationId, siteId },
      data: this.usageData(usage),
    });
  }

  /** Cumul des appels ; `model` absent tant qu'aucun appel n'a répondu (la colonne garde le prévu). */
  private usageData(usage: Usage): Usage {
    return usage;
  }

  private logCost(generationId: string, usage: Usage): void {
    const cost = (usage.costMicroUsd / 1_000_000).toFixed(4);
    this.logger.log(
      `Génération ${generationId} : ${usage.attempts} appel(s), ${usage.inputTokens} + ${usage.outputTokens} tokens, ${cost} $`,
    );
  }
}

/**
 * Validation stricte d'une réponse : JSON, textes (longueurs, autant de services que saisis :
 * l'API garde les titres saisis, aucune coordonnée), puis composition (listes fermées, sections
 * disponibles pour ce métier, pages cohérentes). La sortie structurée d'Anthropic ne garantit
 * pas les listes fermées (énumérations et motifs ne sont que décrits au modèle) : tout est
 * revalidé ici. Exportée pour les tests.
 */
export function checkCopy(text: string, input: AiCopyInput): CheckResult {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, errors: 'La réponse n’est pas un JSON valide.' };
  }
  const { composition: proposed, ...texts } = (json ?? {}) as Record<string, unknown>;
  const parsed = aiCopySchema.safeParse(texts);
  if (!parsed.success) return { ok: false, errors: z.prettifyError(parsed.error) };

  const copy = parsed.data;
  const errors: string[] = [];
  const expected = input.activity.services;
  if (copy.services.length !== expected.length) {
    errors.push(
      `services : exactement ${expected.length} éléments, dans l’ordre ${JSON.stringify(expected)}.`,
    );
  }
  const missing = requiredCopySections(input.trade.trade).filter((type) => !copy[type]);
  if (missing.length) errors.push(`Blocs manquants : ${missing.join(', ')}.`);
  if (!copy.titles) errors.push('Bloc manquant : titles.');
  if (copy.hero.highlights?.length !== 3) errors.push('hero.highlights : exactement 3 éléments.');
  // Titres des services exclus : ce sont ceux saisis, repris tels quels par l'API.
  const written = {
    ...copy,
    services: copy.services.map((service) => service.description),
    composition: proposed,
  };
  if (CONTACT_PATTERN.test(JSON.stringify(written))) {
    errors.push('Aucune adresse web, adresse e-mail ni numéro de téléphone dans les textes.');
  }
  errors.push(...inventedClaims(copy, input));
  if (errors.length) return { ok: false, errors: errors.join('\n') };

  // Rien de bloquant à partir d'ici : composition et style relancent, sans faire échouer.
  const composition = compositionSchema.safeParse(proposed);
  const compositionErrors = composition.success
    ? compositionIssues(
        composition.data,
        composableSections(input.trade.trade, input.activity.emergency),
      )
    : [`composition : ${z.prettifyError(composition.error)}`];
  const valid = composition.success && !compositionErrors.length ? composition.data : undefined;
  const result: AiCopy = { ...copy, composition: valid };
  const issues = [...compositionErrors, ...styleIssues(copy, input)];
  return issues.length
    ? { ok: false, errors: issues.join('\n'), acceptable: result }
    : { ok: true, copy: result };
}
