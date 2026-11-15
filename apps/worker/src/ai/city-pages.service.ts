import { Injectable, Logger } from '@nestjs/common';
import { Prisma, PrismaService } from '@vitrio/server-prisma';
import type { GenerateCityPagesJob } from '@vitrio/server-queues';
import {
  type CityPagesInput,
  cityPagesInputSchema,
  type CityPagesOutput,
  cityPagesOutputSchema,
  citySlug,
} from '@vitrio/site-schema';
import { z } from 'zod';
import { CONTACT_PATTERN, MAX_CALLS } from './ai-copy.service';
import { AiUnavailableError, type CopyMessage, CopyWriter } from './copy-writer';
import { cityPagesSystemPrompt, cityPagesUserPrompt, correctionPrompt } from './prompts';

type Usage = {
  attempts: number;
  inputTokens: number;
  outputTokens: number;
  costMicroUsd: number;
  model?: string;
};

/**
 * Rédaction des pages par ville d'un site Premium (file `ai`) : appelle le modèle, valide
 * strictement la réponse (une page par ville, dans l'ordre, textes distincts, aucune
 * coordonnée), relance avec les erreurs, journalise tokens et coût. N'écrit que la
 * génération : l'éditeur verse les pages dans le brouillon.
 */
@Injectable()
export class CityPagesService {
  private readonly logger = new Logger(CityPagesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly writer: CopyWriter,
  ) {}

  async generate({ siteId, generationId }: GenerateCityPagesJob): Promise<void> {
    const generation = await this.prisma.cityPagesGeneration.findUnique({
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
    const parsed = cityPagesInputSchema.safeParse(generation.input);
    if (!parsed.success) {
      await this.markFailed(siteId, generationId, 'Données illisibles.');
      return;
    }
    const input = parsed.data;
    await this.prisma.cityPagesGeneration.updateMany({
      where: { id: generationId, siteId, status: { in: ['QUEUED', 'RUNNING'] } },
      data: { status: 'RUNNING', startedAt: new Date(), model: this.writer.modelFor('cityPages') },
    });

    const usage: Usage = {
      attempts: generation.attempts,
      inputTokens: generation.inputTokens,
      outputTokens: generation.outputTokens,
      costMicroUsd: generation.costMicroUsd,
    };
    const system = cityPagesSystemPrompt(input);
    const messages: CopyMessage[] = [{ role: 'user', content: cityPagesUserPrompt(input) }];
    let lastErrors = '';
    for (let call = 0; call < MAX_CALLS; call++) {
      let reply;
      try {
        reply = await this.writer.write({
          task: 'cityPages',
          system,
          messages,
          schema: cityPagesOutputSchema,
          // Jusqu'à 10 pages d'environ 1 200 caractères, plus la réflexion du modèle.
          maxTokens: 14_000,
        });
      } catch (error) {
        if (error instanceof AiUnavailableError) {
          await this.markFailed(siteId, generationId, error.message);
          return;
        }
        await this.saveUsage(siteId, generationId, usage);
        throw error;
      }
      usage.attempts += 1;
      usage.inputTokens += reply.inputTokens;
      usage.outputTokens += reply.outputTokens;
      usage.costMicroUsd += reply.costMicroUsd;
      usage.model = reply.model;
      if (reply.refused) {
        await this.saveUsage(siteId, generationId, usage);
        await this.markFailed(siteId, generationId, 'Rédaction refusée par le modèle.');
        return;
      }
      const result = checkCityPages(reply.text, input);
      if (result.ok) {
        await this.prisma.cityPagesGeneration.updateMany({
          where: { id: generationId, siteId, status: 'RUNNING' },
          data: {
            ...this.usageData(usage),
            status: 'SUCCEEDED',
            output: result.output as Prisma.InputJsonValue,
            error: null,
            finishedAt: new Date(),
          },
        });
        this.logCost(generationId, usage);
        return;
      }
      lastErrors = result.errors;
      messages.push(
        { role: 'assistant', content: reply.text },
        { role: 'user', content: correctionPrompt(result.errors) },
      );
    }
    await this.saveUsage(siteId, generationId, usage);
    await this.markFailed(siteId, generationId, `Réponse invalide : ${lastErrors}`.slice(0, 1_000));
    this.logCost(generationId, usage);
  }

  /** Tentatives épuisées ou IA indisponible : l'éditeur propose des pages simples. */
  async markFailed(siteId: string, generationId: string, error: string): Promise<void> {
    await this.prisma.cityPagesGeneration.updateMany({
      where: { id: generationId, siteId, status: { in: ['QUEUED', 'RUNNING'] } },
      data: { status: 'FAILED', error, finishedAt: new Date() },
    });
  }

  private async saveUsage(siteId: string, generationId: string, usage: Usage): Promise<void> {
    await this.prisma.cityPagesGeneration.updateMany({
      where: { id: generationId, siteId },
      data: this.usageData(usage),
    });
  }

  private usageData(usage: Usage): Usage {
    return usage;
  }

  private logCost(generationId: string, usage: Usage): void {
    const cost = (usage.costMicroUsd / 1_000_000).toFixed(4);
    this.logger.log(
      `Pages par ville ${generationId} : ${usage.attempts} appel(s), ${usage.inputTokens} + ${usage.outputTokens} tokens, ${cost} $`,
    );
  }
}

/**
 * Validation stricte d'une réponse : schéma (longueurs), une page par ville demandée dans
 * l'ordre, aucune coordonnée, introductions toutes différentes. Exportée pour les tests.
 */
export function checkCityPages(
  text: string,
  input: CityPagesInput,
): { ok: true; output: CityPagesOutput } | { ok: false; errors: string } {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, errors: 'La réponse n’est pas un JSON valide.' };
  }
  const parsed = cityPagesOutputSchema.safeParse(json);
  if (!parsed.success) return { ok: false, errors: z.prettifyError(parsed.error) };
  const { pages } = parsed.data;
  const errors: string[] = [];
  const written = pages.map((page) => citySlug(page.city));
  const expected = input.cities.map((city) => citySlug(city));
  if (JSON.stringify(written) !== JSON.stringify(expected)) {
    errors.push(`pages : une page par ville, dans l’ordre ${JSON.stringify(input.cities)}.`);
  }
  if (CONTACT_PATTERN.test(JSON.stringify(pages))) {
    errors.push('Aucune adresse web, adresse e-mail ni numéro de téléphone dans les textes.');
  }
  const openings = pages.map((page) => page.intro.slice(0, 60).toLowerCase());
  if (new Set(openings).size !== openings.length) {
    errors.push('Chaque introduction doit être différente des autres, dès la première phrase.');
  }
  return errors.length
    ? { ok: false, errors: errors.join('\n') }
    : { ok: true, output: parsed.data };
}
