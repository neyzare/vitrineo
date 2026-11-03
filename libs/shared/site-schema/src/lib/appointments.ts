import { addDays, parisDay, parisInstant } from '@weboria/shared-types';
import { z } from 'zod';
import { openingHoursSchema, type WeekDay } from './site-content.schema';

/**
 * Prise de rendez-vous en ligne (Premium), partagée par l'API (réglages, réservation), le
 * rendu des sites (créneaux) et le dashboard (réglages). Les heures sont celles de Paris.
 */

/** Choix proposés dans les réglages (listes fermées, vérifiées par l'API). */
export const APPOINTMENT_OPTIONS = {
  durationMinutes: [15, 20, 30, 45, 60, 75, 90, 120, 180],
  bufferMinutes: [0, 5, 10, 15, 30],
  noticeHours: [0, 1, 2, 4, 12, 24, 48],
  horizonDays: [7, 14, 30, 60, 90],
} as const;

const oneOf = (values: readonly number[]) =>
  z
    .number()
    .int()
    .refine((value) => values.includes(value), 'Valeur non proposée.');

export const appointmentSettingsSchema = z.object({
  enabled: z.boolean(),
  durationMinutes: oneOf(APPOINTMENT_OPTIONS.durationMinutes),
  bufferMinutes: oneOf(APPOINTMENT_OPTIONS.bufferMinutes),
  noticeHours: oneOf(APPOINTMENT_OPTIONS.noticeHours),
  horizonDays: oneOf(APPOINTMENT_OPTIONS.horizonDays),
  /** Plages de la semaine où l'on peut réserver (mêmes créneaux que les horaires du site). */
  hours: z.array(openingHoursSchema).max(14),
});
export type AppointmentSettings = z.infer<typeof appointmentSettingsSchema>;

/** Réglages d'un site qui n'a encore rien réglé : désactivé, du mardi au samedi. */
export const DEFAULT_APPOINTMENT_SETTINGS: AppointmentSettings = {
  enabled: false,
  durationMinutes: 60,
  bufferMinutes: 0,
  noticeHours: 12,
  horizonDays: 30,
  hours: [
    { days: ['TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'], opens: '09:00', closes: '18:00' },
    { days: ['SATURDAY'], opens: '09:00', closes: '13:00' },
  ],
};

/** Rendez-vous déjà pris (confirmés), pour retirer leurs créneaux. */
export interface BusyRange {
  startsAt: Date;
  endsAt: Date;
}

export interface DaySlots {
  /** Jour de Paris (`2026-10-14`). */
  day: string;
  /** Heures de début libres (`09:30`), dans l'ordre. */
  times: string[];
}

/** `Date.getUTCDay()` (dimanche = 0) → jour de la semaine du schéma. */
const WEEK_DAY_OF: readonly WeekDay[] = [
  'SUNDAY',
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
];

function weekDay(day: string): WeekDay {
  return WEEK_DAY_OF[new Date(`${day}T12:00:00Z`).getUTCDay()] ?? 'MONDAY';
}

function minutes(time: string): number {
  const [hours, mins] = time.split(':').map(Number);
  return (hours ?? 0) * 60 + (mins ?? 0);
}

function clock(total: number): string {
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/**
 * Créneaux libres de chaque jour, d'aujourd'hui à l'horizon : dans les plages de la semaine,
 * après le délai de prévenance, sans chevaucher un rendez-vous (temps libre compris). Un
 * créneau commence toutes les `durée + temps libre` minutes depuis l'ouverture de la plage.
 */
export function availableSlots(
  settings: AppointmentSettings,
  busy: readonly BusyRange[],
  now: Date,
): DaySlots[] {
  const step = settings.durationMinutes + settings.bufferMinutes;
  const earliest = now.getTime() + settings.noticeHours * 3_600_000;
  const bufferMs = settings.bufferMinutes * 60_000;
  const today = parisDay(now);
  const days: DaySlots[] = [];
  for (let offset = 0; offset <= settings.horizonDays; offset++) {
    const day = addDays(today, offset);
    const ranges = settings.hours.filter((slot) => slot.days.includes(weekDay(day)));
    const times = new Set<string>();
    for (const range of ranges) {
      const close = minutes(range.closes);
      for (
        let start = minutes(range.opens);
        start + settings.durationMinutes <= close;
        start += step
      ) {
        const time = clock(start);
        const startsAt = parisInstant(day, time).getTime();
        const endsAt = startsAt + settings.durationMinutes * 60_000;
        if (startsAt < earliest) continue;
        const taken = busy.some(
          (other) =>
            startsAt < other.endsAt.getTime() + bufferMs &&
            other.startsAt.getTime() < endsAt + bufferMs,
        );
        if (!taken) times.add(time);
      }
    }
    if (times.size) days.push({ day, times: [...times].sort() });
  }
  return days;
}

/** Le créneau demandé fait-il partie des créneaux libres ? (vérifié à la réservation) */
export function isAvailable(
  settings: AppointmentSettings,
  busy: readonly BusyRange[],
  now: Date,
  day: string,
  time: string,
): boolean {
  return availableSlots(settings, busy, now).some(
    (slots) => slots.day === day && slots.times.includes(time),
  );
}
