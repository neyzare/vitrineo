import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { aiCopyWireSchema } from '@vitrio/site-schema';
import type { ZodType } from 'zod';
import { costMicroUsd } from './pricing';

export interface CopyMessage {
  role: 'user' | 'assistant';
  content: string;
}

/** Ce que l'IA rédige : chaque tâche peut avoir son modèle (`AI_MODEL_*`). */
export const AI_TASKS = ['site', 'siteReview', 'cityPages', 'report', 'reviewReply'] as const;
export type AiTask = (typeof AI_TASKS)[number];

export const AI_EFFORTS = ['low', 'medium', 'high'] as const;
export type AiEffort = (typeof AI_EFFORTS)[number];

export interface CopyRequest {
  task: AiTask;
  /**
   * Début du prompt système identique d'un appel à l'autre (règles, exemples) : mis en cache
   * par l'API. Placé avant `system`.
   */
  cachedSystem?: string;
  system: string;
  messages: CopyMessage[];
  /** Schéma de la sortie structurée (textes et composition du site par défaut). */
  schema?: ZodType;
  /** Longueur maximale de la réponse, réflexion du modèle comprise, en tokens. */
  maxTokens?: number;
}

export interface CopyReply {
  /** Texte brut de la réponse (JSON attendu), validé ensuite par le schéma de l'appelant. */
  text: string;
  /** Refus du modèle : inutile de relancer, la réponse serait la même. */
  refused?: boolean;
  /** Modèle qui a répondu (celui de la tâche, ou celui de secours). */
  model: string;
  /** Tokens d'entrée, cache compris. */
  inputTokens: number;
  outputTokens: number;
  /** Coût de l'appel au tarif du modèle, lectures et écritures de cache comprises. */
  costMicroUsd: number;
}

/** IA non configurée (clé absente) : échec immédiat, l'onboarding passe aux textes par défaut. */
export class AiUnavailableError extends Error {}

/** Rédaction par un modèle de langage ; remplaçable dans les tests. */
export abstract class CopyWriter {
  /** Modèle prévu pour cette tâche (`null` : aucun, IA non configurée ou relecture désactivée). */
  abstract modelFor(task: AiTask): string | null;
  abstract write(request: CopyRequest): Promise<CopyReply>;
}

export interface ClaudeSettings {
  /** Modèle par défaut (`ANTHROPIC_MODEL`). */
  model: string;
  /** Modèle propre à une tâche (`AI_MODEL_SITE`…), sinon celui par défaut. */
  taskModels: Partial<Record<AiTask, string>>;
  /** Modèle essayé une fois quand celui de la tâche est indisponible (`AI_FALLBACK_MODEL`). */
  fallbackModel?: string;
  /** Profondeur de réflexion du modèle (`AI_EFFORT`) : plus haut, plus lent et plus cher. */
  effort: AiEffort;
  /** Tarif d'un modèle absent de la grille (`AI_PRICE_*`). */
  fallbackPrice: { input: number; output: number };
}

/**
 * Panne côté Anthropic (surcharge 529, erreur 5xx, délai dépassé, réseau) : un autre modèle
 * peut répondre. Une requête refusée (400, 401, 429) échouerait de la même façon.
 */
export function isOutage(error: unknown): boolean {
  if (error instanceof Anthropic.APIConnectionError) return true;
  return (
    error instanceof Anthropic.APIError && typeof error.status === 'number' && error.status >= 500
  );
}

/**
 * API Claude (SDK officiel). Sortie structurée : le schéma JSON dérivé du schéma Zod de la
 * demande (`aiCopyWireSchema` par défaut : textes et composition) guide la réponse (les
 * énumérations et motifs ne sont que décrits au modèle) ; la validation stricte (longueurs,
 * cohérence) reste faite par le service, qui relance le modèle avec les erreurs.
 */
export class ClaudeCopyWriter extends CopyWriter {
  private readonly client: Anthropic;
  /** Formats de sortie déjà construits, par schéma. */
  private readonly formats = new Map<ZodType, ReturnType<typeof zodOutputFormat>>();

  constructor(
    apiKey: string,
    private readonly settings: ClaudeSettings,
  ) {
    super();
    // Aucune nouvelle tentative du SDK : chaque appel est payant, et le job BullMQ a ses
    // propres tentatives (2). Pire cas d'un job sans modèle de secours : 3 appels × 120 s × 2
    // = 12 min, sous le délai d'expiration de l'API (15 min). 120 s : une rédaction complète
    // fait jusqu'à 12 000 tokens, réflexion comprise.
    this.client = new Anthropic({ apiKey, maxRetries: 0, timeout: 120_000 });
  }

  modelFor(task: 'siteReview'): string | null;
  modelFor(task: Exclude<AiTask, 'siteReview'>): string;
  modelFor(task: AiTask): string | null;
  modelFor(task: AiTask): string | null {
    // Relecture : un appel payant de plus par site, seulement si son modèle est choisi.
    if (task === 'siteReview') return this.settings.taskModels.siteReview ?? null;
    return this.settings.taskModels[task] ?? this.settings.model;
  }

  async write(request: CopyRequest): Promise<CopyReply> {
    const model = this.modelFor(request.task) ?? this.settings.model;
    const fallback = this.settings.fallbackModel;
    try {
      return await this.call(model, request);
    } catch (error) {
      if (!fallback || fallback === model || !isOutage(error)) throw error;
      // Un seul essai sur le modèle de secours ; s'il échoue aussi, BullMQ rejoue le job.
      return this.call(fallback, request);
    }
  }

  private async call(model: string, request: CopyRequest): Promise<CopyReply> {
    const schema = request.schema ?? aiCopyWireSchema;
    let format = this.formats.get(schema);
    if (!format) {
      format = zodOutputFormat(schema);
      this.formats.set(schema, format);
    }
    const message = await this.client.messages.create({
      model,
      max_tokens: request.maxTokens ?? 3_000,
      // Le cache est un préfixe : la partie stable d'abord, marquée, puis celle du site.
      system: request.cachedSystem
        ? [
            { type: 'text', text: request.cachedSystem, cache_control: { type: 'ephemeral' } },
            { type: 'text', text: request.system },
          ]
        : request.system,
      messages: request.messages,
      output_config: { format, effort: this.settings.effort },
    });
    const text = message.content
      .flatMap((block) => (block.type === 'text' ? [block.text] : []))
      .join('');
    const usage = {
      input: message.usage.input_tokens,
      cacheWrite: message.usage.cache_creation_input_tokens ?? 0,
      cacheRead: message.usage.cache_read_input_tokens ?? 0,
      output: message.usage.output_tokens,
    };
    return {
      text,
      refused: message.stop_reason === 'refusal',
      model,
      inputTokens: usage.input + usage.cacheWrite + usage.cacheRead,
      outputTokens: usage.output,
      costMicroUsd: costMicroUsd(model, usage, this.settings.fallbackPrice),
    };
  }
}

/** Sans ANTHROPIC_API_KEY (local, tests) : aucune rédaction, textes par défaut. */
export class UnconfiguredCopyWriter extends CopyWriter {
  modelFor(): null {
    return null;
  }

  write(): Promise<CopyReply> {
    return Promise.reject(new AiUnavailableError('ANTHROPIC_API_KEY absente.'));
  }
}
