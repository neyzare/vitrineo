import type { WeekDay } from '@weboria/site-schema';

const DAY_SHORT: Readonly<Record<WeekDay, string>> = {
  MONDAY: 'lun.',
  TUESDAY: 'mar.',
  WEDNESDAY: 'mer.',
  THURSDAY: 'jeu.',
  FRIDAY: 'ven.',
  SATURDAY: 'sam.',
  SUNDAY: 'dim.',
};

const DAY_ORDER: readonly WeekDay[] = [
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
  'SUNDAY',
];

/** Jours schema.org (`Monday`…). */
export const SCHEMA_ORG_DAYS: Readonly<Record<WeekDay, string>> = {
  MONDAY: 'Monday',
  TUESDAY: 'Tuesday',
  WEDNESDAY: 'Wednesday',
  THURSDAY: 'Thursday',
  FRIDAY: 'Friday',
  SATURDAY: 'Saturday',
  SUNDAY: 'Sunday',
};

/** « Lun. au sam. », « Lun., mer. et ven. », « Dim. ». */
export function formatDays(days: readonly WeekDay[]): string {
  const sorted = [...new Set(days)].sort((a, b) => DAY_ORDER.indexOf(a) - DAY_ORDER.indexOf(b));
  const indexes = sorted.map((day) => DAY_ORDER.indexOf(day));
  const consecutive = indexes.every((value, i) => i === 0 || value === (indexes[i - 1] ?? 0) + 1);
  const labels = sorted.map((day) => DAY_SHORT[day]);
  let text: string;
  if (sorted.length > 2 && consecutive) text = `${labels[0]} au ${labels[labels.length - 1]}`;
  else if (labels.length > 1)
    text = `${labels.slice(0, -1).join(', ')} et ${labels[labels.length - 1]}`;
  else text = labels[0] ?? '';
  return text.charAt(0).toLocaleUpperCase('fr-FR') + text.slice(1);
}

/** « 08:00 » → « 8h », « 08:30 » → « 8h30 ». */
export function formatTime(time: string): string {
  const [hours, minutes] = time.split(':');
  return `${Number(hours)}h${minutes === '00' ? '' : minutes}`;
}

/** « 4,9 ». */
export function formatRating(rating: number): string {
  return rating.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

/** Lien `tel:` : chiffres seulement, « + » international gardé. */
export function telHref(phone: string): string {
  const international = phone.trim().startsWith('+');
  return `tel:${international ? '+' : ''}${phone.replace(/\(0\)/g, '').replace(/\D/g, '')}`;
}

/** « 36 mois » → « 3 ans ». */
export function formatMonths(months: number): string {
  if (months % 12 !== 0) return `${months} mois`;
  return months === 12 ? '1 an' : `${months / 12} ans`;
}
