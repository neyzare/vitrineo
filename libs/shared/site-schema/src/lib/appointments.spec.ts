import { parisInstant } from '@weboria/shared-types';
import {
  type AppointmentSettings,
  appointmentSettingsSchema,
  availableSlots,
  DEFAULT_APPOINTMENT_SETTINGS,
  isAvailable,
} from './appointments';

const SETTINGS: AppointmentSettings = {
  enabled: true,
  durationMinutes: 60,
  bufferMinutes: 0,
  noticeHours: 0,
  horizonDays: 7,
  // Mardi de 9 h à 12 h : trois créneaux.
  hours: [{ days: ['TUESDAY'], opens: '09:00', closes: '12:00' }],
};

// Lundi 12 octobre 2026, 10 h à Paris.
const NOW = parisInstant('2026-10-12', '10:00');

describe('créneaux de rendez-vous', () => {
  it('découpe les plages de la semaine selon la durée', () => {
    expect(availableSlots(SETTINGS, [], NOW)).toEqual([
      { day: '2026-10-13', times: ['09:00', '10:00', '11:00'] },
    ]);
  });

  it('retire les rendez-vous pris, temps libre compris', () => {
    const busy = [
      {
        startsAt: parisInstant('2026-10-13', '10:00'),
        endsAt: parisInstant('2026-10-13', '11:00'),
      },
    ];
    expect(availableSlots(SETTINGS, busy, NOW)[0]?.times).toEqual(['09:00', '11:00']);
    const withBuffer = { ...SETTINGS, bufferMinutes: 15 };
    // Pas de 75 min (9 h, 10 h 15) : 9 h finit collé au rendez-vous de 10 h, 10 h 15 le
    // chevauche ; avec 15 min de temps libre, aucun ne reste.
    expect(availableSlots(withBuffer, busy, NOW)).toEqual([]);
  });

  it('respecte le délai de prévenance et l’horizon', () => {
    const tuesdayMorning = parisInstant('2026-10-13', '08:30');
    // Mardi 8 h 30 avec 2 h de prévenance : 9 h et 10 h sont trop proches.
    expect(availableSlots({ ...SETTINGS, noticeHours: 2 }, [], tuesdayMorning)[0]?.times).toEqual([
      '11:00',
    ]);
    expect(availableSlots({ ...SETTINGS, horizonDays: 0 }, [], NOW)).toEqual([]);
  });

  it('suit l’heure de Paris au passage à l’heure d’hiver', () => {
    // Dimanche 25 octobre 2026 : passage à l'heure d'hiver ; 9 h à Paris = 8 h UTC.
    const sunday = {
      ...SETTINGS,
      hours: [{ days: ['SUNDAY' as const], opens: '09:00', closes: '10:00' }],
    };
    expect(parisInstant('2026-10-25', '09:00').toISOString()).toBe('2026-10-25T08:00:00.000Z');
    expect(parisInstant('2026-10-24', '09:00').toISOString()).toBe('2026-10-24T07:00:00.000Z');
    expect(availableSlots({ ...sunday, horizonDays: 14 }, [], NOW)[0]).toEqual({
      day: '2026-10-18',
      times: ['09:00'],
    });
  });

  it('ne valide que les créneaux libres', () => {
    expect(isAvailable(SETTINGS, [], NOW, '2026-10-13', '10:00')).toBe(true);
    expect(isAvailable(SETTINGS, [], NOW, '2026-10-13', '10:30')).toBe(false);
    expect(isAvailable(SETTINGS, [], NOW, '2026-10-12', '09:00')).toBe(false);
  });

  it('refuse des réglages hors des listes proposées', () => {
    expect(appointmentSettingsSchema.safeParse(DEFAULT_APPOINTMENT_SETTINGS).success).toBe(true);
    expect(
      appointmentSettingsSchema.safeParse({ ...DEFAULT_APPOINTMENT_SETTINGS, durationMinutes: 37 })
        .success,
    ).toBe(false);
  });
});
