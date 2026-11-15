import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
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
import type { WorkerEnv } from '../config/env';
import { inventedClaims, styleIssues } from './copy-quality';
import { AiUnavailableError, type CopyMessage, CopyWriter } from './copy-writer';
import { correctionPrompt, systemPrompt, userPrompt } from './prompts';

/** Appels au modèle par génération : le premier, puis 2 nouvelles tentatives sur réponse invalide. */
export const MAX_CALLS = 3;

/** Coordonnées dans un texte rédigé : interdites (ajoutées par le site, jamais par l'IA). */
export const CONTACT_PATTERN = /https?:\/\/|www\.|@|\b0[1-9](?:[ .-]?\d{2}){4}\b|\+33/i;

/** Longueur maximale d'une rédaction complète (textes, sections et composition), en tokens. */
const MAX_TOKENS = 6_000;

/**
 * `acceptable` : la copie est publiable malgré les erreurs (composition incohérente, retirée :
 * celle par défaut du métier s'appliquera ; ou défauts de style). Elle relance le modèle, mais
 * est gardée si le dernier appel n'a pas mieux fait. Sans `acceptable`, l'erreur est bloquante.
 */
type CheckResult = { ok: true; copy: AiCopy } | { ok: false; errors: string; acceptable?: AiCopy };

/**
 * Rédaction des textes d'un site (file `ai`) : appelle le modèle, valide strictement la
 * réponse, relance avec les erreurs, et journalise tokens et coût dans `AiGeneration`.
 * N'écrit que la génération : le contenu du site est construit par l'API.
 */
@Injectable()
export class AiCopyService {
  private readonly logger = new Logger(AiCopyService.name);
  private readonly priceInput: number;
  private readonly priceOutput: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly writer: CopyWriter,
    config: ConfigService<WorkerEnv, true>,
  ) {
    this.priceInput = config.get('AI_PRICE_INPUT_USD_PER_MTOK', { infer: true });
    this.priceOutput = config.get('AI_PRICE_OUTPUT_USD_PER_MTOK', { infer: true });
  }

  async generate({ siteId, generationId }: GenerateCopyJob): Promise<void> {
    const generation = await this.prisma.aiGeneration.findUnique({
      where: { id_siteId: { id: generationId, siteId } },
      select: { status: true, input: true, attempts: true, inputTokens: true, outputTokens: true },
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
      data: { status: 'RUNNING', startedAt: new Date(), model: this.writer.model },
    });

    // Cumulés sur les tentatives du job (un job rejoué après une panne garde les premiers appels).
    const usage = {
      attempts: generation.attempts,
      inputTokens: generation.inputTokens,
      outputTokens: generation.outputTokens,
    };
    const system = systemPrompt(input);
    const messages: CopyMessage[] = [{ role: 'user', content: userPrompt(input) }];
    let lastErrors = '';

    for (let call = 0; call < MAX_CALLS; call++) {
      let reply;
      try {
        reply = await this.writer.write({ system, messages, maxTokens: MAX_TOKENS });
      } catch (error) {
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
      if (reply.refused) {
        await this.saveUsage(siteId, generationId, usage);
        await this.markFailed(siteId, generationId, 'Rédaction refusée par le modèle.');
        this.logCost(generationId, usage);
        return;
      }

      const result = checkCopy(reply.text, input);
      if (result.ok) {
        await this.succeed(siteId, generationId, usage, result.copy);
        return;
      }
      lastErrors = result.errors;
      if (result.acceptable && call === MAX_CALLS - 1) {
        // Rien de bloquant, mais des défauts restent (style, ou composition incohérente,
        // remplacée par celle du métier) : la copie est gardée, jamais d'échec pour cela.
        this.logger.warn(`Génération ${generationId} : gardée avec défauts (${result.errors}).`);
        await this.succeed(siteId, generationId, usage, result.acceptable);
        return;
      }
      messages.push(
        { role: 'assistant', content: reply.text },
        { role: 'user', content: correctionPrompt(result.errors) },
      );
    }

    await this.saveUsage(siteId, generationId, usage);
    await this.markFailed(siteId, generationId, `Réponse invalide : ${lastErrors}`.slice(0, 1_000));
    this.logCost(generationId, usage);
  }

  /**
   * Copie validée enregistrée, seulement si la génération est toujours en cours : une
   * génération expirée par l'API (remplacée depuis) ne redevient pas un succès.
   */
  private async succeed(
    siteId: string,
    generationId: string,
    usage: { attempts: number; inputTokens: number; outputTokens: number },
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

  private async saveUsage(
    siteId: string,
    generationId: string,
    usage: { attempts: number; inputTokens: number; outputTokens: number },
  ): Promise<void> {
    await this.prisma.aiGeneration.updateMany({
      where: { id: generationId, siteId },
      data: this.usageData(usage),
    });
  }

  private usageData(usage: { attempts: number; inputTokens: number; outputTokens: number }) {
    return {
      attempts: usage.attempts,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      costMicroUsd: this.costMicroUsd(usage),
    };
  }

  /** Prix en dollars par million de tokens = micro-dollars par token. */
  private costMicroUsd(usage: { inputTokens: number; outputTokens: number }): number {
    return Math.round(usage.inputTokens * this.priceInput + usage.outputTokens * this.priceOutput);
  }

  private logCost(
    generationId: string,
    usage: { attempts: number; inputTokens: number; outputTokens: number },
  ): void {
    const cost = (this.costMicroUsd(usage) / 1_000_000).toFixed(4);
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
