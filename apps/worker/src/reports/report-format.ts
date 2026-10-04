/** Espace insécable : un délai ne se coupe jamais en fin de ligne. */
const NBSP = '\u00a0';

/** « 9 h », « 2 h 40 », « 35 min ». */
export function formatDelay(minutes: number): string {
  const rounded = Math.round(minutes);
  if (rounded < 60) return `${rounded}${NBSP}min`;
  const hours = Math.floor(rounded / 60);
  const rest = rounded % 60;
  return rest ? `${hours}${NBSP}h${NBSP}${String(rest).padStart(2, '0')}` : `${hours}${NBSP}h`;
}

export function average(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}
