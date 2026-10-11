/**
 * Jours calendaires de Paris : les statistiques (`DailyStat.date`) sont stockées par jour de
 * Paris, et les périodes de l'écran Accueil se comptent aussi en jours de Paris.
 * Un jour est représenté par une chaîne `AAAA-MM-JJ`.
 */
const TIME_ZONE = 'Europe/Paris';
const DAY_MS = 24 * 60 * 60 * 1000;

/** Jour de Paris d'un instant. */
export function parisDay(instant: Date): string {
  return instant.toLocaleDateString('sv-SE', { timeZone: TIME_ZONE });
}

/** Jour décalé de `delta` jours. */
export function addDays(day: string, delta: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + delta * DAY_MS).toISOString().slice(0, 10);
}

/** Valeur à passer à Prisma pour une colonne `@db.Date`. */
export function dateColumn(day: string): Date {
  return new Date(`${day}T00:00:00Z`);
}

/** Jour d'une colonne `@db.Date` lue par Prisma. */
export function dayOf(dateColumnValue: Date): string {
  return dateColumnValue.toISOString().slice(0, 10);
}

/** Instant du début (minuit) d'un jour de Paris, en tenant compte de l'heure d'été. */
export function startOfParisDay(day: string): Date {
  const utcMidnight = new Date(`${day}T00:00:00Z`);
  return new Date(utcMidnight.getTime() - parisOffsetMs(utcMidnight));
}

/**
 * Instant d'une heure de Paris (`2026-10-14`, `09:30`), heure d'été comprise. Une heure qui
 * n'existe pas (passage à l'heure d'été) donne l'instant juste après le saut.
 */
export function parisInstant(day: string, time: string): Date {
  const asUtc = Date.parse(`${day}T${time}:00Z`);
  const guess = asUtc - parisOffsetMs(new Date(asUtc));
  return new Date(asUtc - parisOffsetMs(new Date(guess)));
}

/** Heure de Paris d'un instant (`09:30`). */
export function parisTime(instant: Date): string {
  return instant.toLocaleTimeString('fr-FR', {
    timeZone: TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
}

/** Décalage de Paris par rapport à UTC à cet instant (+1 h ou +2 h). */
function parisOffsetMs(instant: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(instant);
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  const asUtc = Date.UTC(
    value('year'),
    value('month') - 1,
    value('day'),
    value('hour'),
    value('minute'),
    value('second'),
  );
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}
