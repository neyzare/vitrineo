/** Formats d'affichage en français (maquettes : « 1 284 », « 3,9 % », « Hier 18:42 »). */
const TIME_ZONE = 'Europe/Paris';

const integer = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
const oneDecimal = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });

/** Séparateur de milliers : espace insécable normale (l'espace fine d'Intl paraît collée). */
export function formatInteger(value: number): string {
  return integer.format(value).replace(/\u202f/g, '\u00a0');
}

/** Montant en centimes → « 59,00 € » (« 59 € » avec `round` pour un montant rond). */
export function formatEuros(cents: number, options: { round?: boolean } = {}): string {
  const whole = options.round && cents % 100 === 0;
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  }).format(cents / 100);
}

export function formatDecimal(value: number): string {
  return oneDecimal.format(value);
}

export function formatPercent(value: number): string {
  return `${oneDecimal.format(value)} %`;
}

export interface Variation {
  /** Texte sans flèche (« 27 % », « 0,4 pt », « 3 »). */
  text: string;
  trend: 'up' | 'down' | 'flat';
}

/**
 * Variation entre deux périodes : en pourcentage pour un volume, en points pour un taux,
 * en valeur absolue pour de petits nombres. `null` quand la période précédente est vide
 * (pas de comparaison qui ait du sens).
 */
export function variation(
  value: number,
  previous: number,
  kind: 'percent' | 'points' | 'absolute',
): Variation | null {
  const trend = value > previous ? 'up' : value < previous ? 'down' : 'flat';
  if (kind === 'points') {
    return { text: `${oneDecimal.format(Math.abs(value - previous))} pt`, trend };
  }
  if (kind === 'absolute') {
    return { text: integer.format(Math.abs(value - previous)), trend };
  }
  if (previous === 0) return null;
  return { text: `${integer.format(Math.abs(((value - previous) / previous) * 100))} %`, trend };
}

/** « Aujourd'hui 9:15 », « Hier 18:42 », « Lun. 16:20 » (dans la semaine), sinon « 12/09 ». */
export function formatReceivedAt(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const day = (d: Date) => d.toLocaleDateString('sv-SE', { timeZone: TIME_ZONE });
  const time = date.toLocaleTimeString('fr-FR', {
    timeZone: TIME_ZONE,
    hour: 'numeric',
    minute: '2-digit',
  });
  const daysAgo = Math.round((Date.parse(day(now)) - Date.parse(day(date))) / 86_400_000);
  if (daysAgo === 0) return `Aujourd’hui ${time}`;
  if (daysAgo === 1) return `Hier ${time}`;
  if (daysAgo > 1 && daysAgo < 7) {
    const weekday = date.toLocaleDateString('fr-FR', { timeZone: TIME_ZONE, weekday: 'short' });
    return `${capitalize(weekday)} ${time}`;
  }
  return date.toLocaleDateString('fr-FR', {
    timeZone: TIME_ZONE,
    day: '2-digit',
    month: '2-digit',
  });
}

/**
 * Complément de « La plus ancienne date … » : « d'aujourd'hui, 9h15 », « d'hier, 18h42 »,
 * « de lundi, 16h20 », sinon « du 12/09 ».
 */
export function formatSince(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const day = (d: Date) => d.toLocaleDateString('sv-SE', { timeZone: TIME_ZONE });
  const time = date
    .toLocaleTimeString('fr-FR', { timeZone: TIME_ZONE, hour: 'numeric', minute: '2-digit' })
    .replace(':', 'h');
  const daysAgo = Math.round((Date.parse(day(now)) - Date.parse(day(date))) / 86_400_000);
  if (daysAgo === 0) return `d’aujourd’hui, ${time}`;
  if (daysAgo === 1) return `d’hier, ${time}`;
  if (daysAgo > 1 && daysAgo < 7) {
    return `de ${date.toLocaleDateString('fr-FR', { timeZone: TIME_ZONE, weekday: 'long' })}, ${time}`;
  }
  return `du ${date.toLocaleDateString('fr-FR', { timeZone: TIME_ZONE, day: '2-digit', month: '2-digit' })}`;
}

/** Version courte pour les listes mobiles : « 9:15 », « Hier », « Lun. », sinon « 12/09 ». */
export function formatReceivedShort(iso: string, now = new Date()): string {
  const full = formatReceivedAt(iso, now);
  if (full.startsWith('Aujourd’hui ')) return full.slice('Aujourd’hui '.length);
  if (full.startsWith('Hier ')) return 'Hier';
  return full.split(' ')[0] ?? full;
}

/** Jour court (« 1 sept. ») d'une date `AAAA-MM-JJ`. */
export function formatShortDay(day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString('fr-FR', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
  });
}

/** Mois en toutes lettres d'une date `AAAA-MM-JJ` (« octobre »). */
export function formatMonth(day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString('fr-FR', {
    timeZone: 'UTC',
    month: 'long',
  });
}

function capitalize(value: string): string {
  return value.charAt(0).toLocaleUpperCase('fr-FR') + value.slice(1);
}

/** Ancienneté d'un événement passé : « à l’instant », « il y a 5 min », « il y a 3 jours ». */
export function formatAgo(iso: string, now = new Date()): string {
  const minutes = Math.max(0, Math.round((now.getTime() - Date.parse(iso)) / 60_000));
  if (minutes < 1) return 'à l’instant';
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  const days = Math.round(hours / 24);
  if (days === 1) return 'hier';
  if (days < 31) return `il y a ${days} jours`;
  return `le ${new Date(iso).toLocaleDateString('fr-FR', { timeZone: TIME_ZONE, day: 'numeric', month: 'long' })}`;
}
