/**
 * Coût d'un appel au modèle, en micro-dollars (1 $ par million de tokens = 1 micro-dollar par
 * token). Grille Anthropic par modèle ; un modèle absent prend le tarif de repli
 * (`AI_PRICE_INPUT_USD_PER_MTOK`, `AI_PRICE_OUTPUT_USD_PER_MTOK`), lecture de cache à 10 %.
 * À tenir à jour quand la grille change : https://www.anthropic.com/pricing
 */
export interface ModelPrice {
  /** Dollars par million de tokens. */
  input: number;
  output: number;
  cacheRead: number;
}

export const MODEL_PRICES: Readonly<Record<string, ModelPrice>> = {
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1 },
  'claude-sonnet-5': { input: 2, output: 10, cacheRead: 0.2 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01 },
};

/** Écriture en cache (durée de 5 minutes) : 1,25 fois le prix d'entrée. */
const CACHE_WRITE_FACTOR = 1.25;

export interface TokenUsage {
  /** Tokens d'entrée facturés plein tarif (hors cache). */
  input: number;
  cacheWrite: number;
  cacheRead: number;
  output: number;
}

export function costMicroUsd(
  model: string,
  usage: TokenUsage,
  fallback: { input: number; output: number },
): number {
  const price = MODEL_PRICES[model] ?? { ...fallback, cacheRead: fallback.input * 0.1 };
  return Math.round(
    usage.input * price.input +
      usage.cacheWrite * price.input * CACHE_WRITE_FACTOR +
      usage.cacheRead * price.cacheRead +
      usage.output * price.output,
  );
}
