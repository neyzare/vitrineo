import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { aiCopyOutputSchema } from '@vitrio/site-schema';
import type { ZodType } from 'zod';

export interface CopyMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface CopyRequest {
  system: string;
  messages: CopyMessage[];
  /** Schéma de la sortie structurée (textes et composition du site par défaut). */
  schema?: ZodType;
  /** Longueur maximale de la réponse, en tokens. */
  maxTokens?: number;
}

export interface CopyReply {
  /** Texte brut de la réponse (JSON attendu), validé ensuite par le schéma de l'appelant. */
  text: string;
  /** Refus du modèle : inutile de relancer, la réponse serait la même. */
  refused?: boolean;
  inputTokens: number;
  outputTokens: number;
}

/** IA non configurée (clé absente) : échec immédiat, l'onboarding passe aux textes par défaut. */
export class AiUnavailableError extends Error {}

/** Rédaction par un modèle de langage ; remplaçable dans les tests. */
export abstract class CopyWriter {
  /** Modèle appelé, journalisé avec chaque génération (`null` : aucun). */
  abstract readonly model: string | null;
  abstract write(request: CopyRequest): Promise<CopyReply>;
}

/**
 * API Claude (SDK officiel). Sortie structurée : le schéma JSON dérivé du schéma Zod de la
 * demande (`aiCopyOutputSchema` par défaut : textes et composition) guide la réponse (les
 * énumérations et motifs ne sont que décrits au modèle) ; la validation stricte (longueurs, cohérence) reste faite par le
 * service, qui relance le modèle avec les erreurs.
 */
export class ClaudeCopyWriter extends CopyWriter {
  private readonly client: Anthropic;
  /** Formats de sortie déjà construits, par schéma. */
  private readonly formats = new Map<ZodType, ReturnType<typeof zodOutputFormat>>();

  constructor(
    apiKey: string,
    readonly model: string,
  ) {
    super();
    // Aucune nouvelle tentative du SDK : chaque appel est payant, et le job BullMQ a ses
    // propres tentatives (2). Pire cas d'un job : 3 appels × 90 s × 2 = 9 min, sous le délai
    // d'expiration de l'API (15 min). 90 s : une rédaction complète fait jusqu'à 6 000 tokens.
    this.client = new Anthropic({ apiKey, maxRetries: 0, timeout: 90_000 });
  }

  async write(request: CopyRequest): Promise<CopyReply> {
    const schema = request.schema ?? aiCopyOutputSchema;
    let format = this.formats.get(schema);
    if (!format) {
      format = zodOutputFormat(schema);
      this.formats.set(schema, format);
    }
    const message = await this.client.messages.create({
      model: this.model,
      max_tokens: request.maxTokens ?? 3_000,
      system: request.system,
      messages: request.messages,
      output_config: { format },
    });
    const text = message.content
      .flatMap((block) => (block.type === 'text' ? [block.text] : []))
      .join('');
    return {
      text,
      refused: message.stop_reason === 'refusal',
      inputTokens: message.usage.input_tokens,
      outputTokens: message.usage.output_tokens,
    };
  }
}

/** Sans ANTHROPIC_API_KEY (local, tests) : aucune rédaction, textes par défaut. */
export class UnconfiguredCopyWriter extends CopyWriter {
  readonly model = null;

  write(): Promise<CopyReply> {
    return Promise.reject(new AiUnavailableError('ANTHROPIC_API_KEY absente.'));
  }
}
