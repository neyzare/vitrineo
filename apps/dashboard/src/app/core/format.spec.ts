import {
  formatEuros,
  formatInteger,
  formatMonth,
  formatPercent,
  formatReceivedAt,
  formatReceivedShort,
  formatSince,
  formatShortDay,
  variation,
} from './format';

/** Intl sépare les milliers par une espace fine insécable : on compare sans elle. */
const plain = (value: string) => value.replace(/[\u202f\u00a0]/g, ' ');

describe('format', () => {
  it('formate nombres et pourcentages à la française', () => {
    expect(plain(formatInteger(1284))).toBe('1 284');
    expect(plain(formatPercent(3.9))).toBe('3,9 %');
    expect(plain(formatEuros(7080))).toBe('70,80 €');
    expect(plain(formatEuros(5900, { round: true }))).toBe('59 €');
    expect(plain(formatEuros(7080, { round: true }))).toBe('70,80 €');
  });

  it('exprime les variations en %, en points ou en valeur absolue', () => {
    expect(variation(14, 11, 'percent')).toEqual({
      text: expect.stringMatching(/^27\s%$/),
      trend: 'up',
    });
    expect(variation(3.9, 4.3, 'points')).toEqual({ text: '0,4 pt', trend: 'down' });
    expect(variation(8, 5, 'absolute')).toEqual({ text: '3', trend: 'up' });
    expect(variation(5, 0, 'percent')).toBeNull();
  });

  it('affiche l’heure de réception de façon relative', () => {
    const now = new Date('2026-09-25T12:00:00+02:00');
    expect(formatReceivedAt('2026-09-25T09:15:00+02:00', now)).toBe('Aujourd’hui 9:15');
    expect(formatReceivedAt('2026-09-24T18:42:00+02:00', now)).toBe('Hier 18:42');
    expect(formatReceivedAt('2026-09-12T10:00:00+02:00', now)).toBe('12/09');
  });

  it('dit depuis quand attend la plus ancienne demande', () => {
    const now = new Date('2026-09-25T12:00:00+02:00');
    expect(formatSince('2026-09-24T18:42:00+02:00', now)).toBe('d’hier, 18h42');
    expect(formatSince('2026-09-21T16:20:00+02:00', now)).toBe('de lundi, 16h20');
    expect(formatSince('2026-09-12T10:00:00+02:00', now)).toBe('du 12/09');
  });

  it('raccourcit l’heure de réception pour les listes mobiles', () => {
    const now = new Date('2026-09-25T12:00:00+02:00');
    expect(formatReceivedShort('2026-09-25T09:15:00+02:00', now)).toBe('9:15');
    expect(formatReceivedShort('2026-09-24T18:42:00+02:00', now)).toBe('Hier');
    expect(formatReceivedShort('2026-09-21T16:20:00+02:00', now)).toBe('Lun.');
  });

  it('formate les jours et les mois', () => {
    expect(formatShortDay('2026-09-01')).toBe('1 sept.');
    expect(formatMonth('2026-10-01')).toBe('octobre');
  });
});
