import { addDays, dateColumn, dayOf, parisDay, startOfParisDay } from './paris-time';

describe('paris-time', () => {
  it('donne le jour de Paris, pas le jour UTC', () => {
    // 23 h 30 UTC le 25 septembre = 1 h 30 à Paris le 26.
    expect(parisDay(new Date('2026-09-25T23:30:00Z'))).toBe('2026-09-26');
  });

  it('décale les jours, y compris d’un mois à l’autre', () => {
    expect(addDays('2026-09-30', 1)).toBe('2026-10-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('convertit vers et depuis une colonne date', () => {
    expect(dayOf(dateColumn('2026-09-25'))).toBe('2026-09-25');
  });

  it('calcule minuit à Paris les jours de changement d’heure', () => {
    // Passage à l'heure d'été le 29 mars à 2 h, retour à l'heure d'hiver le 25 octobre à 3 h.
    expect(startOfParisDay('2026-03-29').toISOString()).toBe('2026-03-28T23:00:00.000Z');
    expect(startOfParisDay('2026-10-25').toISOString()).toBe('2026-10-24T22:00:00.000Z');
    expect(parisDay(new Date('2026-10-25T23:30:00Z'))).toBe('2026-10-26');
  });

  it('calcule minuit à Paris en heure d’été et d’hiver', () => {
    expect(startOfParisDay('2026-09-25').toISOString()).toBe('2026-09-24T22:00:00.000Z');
    expect(startOfParisDay('2026-12-25').toISOString()).toBe('2026-12-24T23:00:00.000Z');
  });
});
