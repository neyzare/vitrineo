import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { aiCopySchema } from '@vitrio/site-schema';

export interface CopyMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface CopyRequest {
  system: string;
  messages: CopyMessage[];
}

export interface CopyReply {
  /** Texte brut de la réponse (JSON attendu), validé ensuite par `aiCopySchema`. */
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
 * API Claude (SDK officiel). Sortie structurée : le schéma JSON dérivé de `aiCopySchema`
 * contraint la réponse ; la validation stricte (longueurs, cohérence) reste faite par le
 * service, qui relance le modèle avec les erreurs.
 */
export class ClaudeCopyWriter extends CopyWriter {
  private readonly client: Anthropic;
  private readonly format = zodOutputFormat(aiCopySchema);

  constructor(
    apiKey: string,
    readonly model: string,
  ) {
    super();
    // Aucune nouvelle tentative du SDK : chaque appel est payant, et le job BullMQ a ses
    // propres tentatives (2). Pire cas d'un job : 3 appels × 45 s × 2, sous le délai d'expiration
    // de l'API (15 min).
    this.client = new Anthropic({ apiKey, maxRetries: 0, timeout: 45_000 });
  }

  async write(request: CopyRequest): Promise<CopyReply> {
    const message = await this.client.messages.create({
      model: this.model,
      max_tokens: 3_000,
      system: request.system,
      messages: request.messages,
      output_config: { format: this.format },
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
