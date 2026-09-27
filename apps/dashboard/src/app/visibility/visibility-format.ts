import { formatDecimal, formatInteger } from '../core/format';

/** Durée lisible : « 42 s », « 1 min 42 », « 1 h 05 ». */
export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  if (total < 60) return `${total} s`;
  if (total < 3600) {
    return `${Math.floor(total / 60)} min ${String(total % 60).padStart(2, '0')}`;
  }
  return `${Math.floor(total / 3600)} h ${String(Math.floor((total % 3600) / 60)).padStart(2, '0')}`;
}

/** « 1 place », « 2,5 places » (la valeur est absolue). */
export function formatPlaces(places: number): string {
  const value = Math.abs(places);
  return `${formatDecimal(value)} ${value >= 2 ? 'places' : 'place'}`;
}

/**
 * Écart de temps entre deux périodes : « 6 s », « 1 min 10 » ; `null` sans période
 * précédente ou sans écart.
 */
export function durationChange(
  value: number,
  previous: number,
): { text: string; trend: 'up' | 'down' } | null {
  if (previous === 0 || value === previous) return null;
  return {
    text: formatDuration(Math.abs(value - previous)),
    trend: value > previous ? 'up' : 'down',
  };
}

const fixedDecimal = new Intl.NumberFormat('fr-FR', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

/** Nombre à une décimale fixe, comme les colonnes de la maquette (« 9,0 »). */
export function formatFixed(value: number): string {
  return fixedDecimal.format(value);
}

/** Taux en pourcentage (« 7,3 % », « 4,0 % »). */
export function formatRate(value: number): string {
  return `${formatFixed(value)} %`;
}

export { formatDecimal, formatInteger };
