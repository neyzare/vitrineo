import type { DailyPoint } from '@weboria/shared-types';
import { group } from './visits-chart';

const days = (from: string, count: number): DailyPoint[] =>
  Array.from({ length: count }, (_, i) => ({
    date: new Date(Date.parse(`${from}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10),
    visits: 10,
    leads: 1,
  }));

describe('group (graphique Visites et demandes)', () => {
  it('garde un point par jour', () => {
    expect(group(days('2026-09-01', 30), 'day')).toHaveLength(30);
  });

  it('regroupe par semaine du lundi au dimanche, sans étiquette hors période', () => {
    // Le 3 septembre 2026 est un jeudi : la première semaine ne couvre que 4 jours.
    const weeks = group(days('2026-09-03', 11), 'week');
    expect(weeks.map((week) => week.visits)).toEqual([40, 70]);
    expect(weeks[0]?.label).toBe('3 sept.');
  });

  it('regroupe par mois', () => {
    const months = group(days('2026-08-30', 5), 'month');
    expect(months.map((month) => month.leads)).toEqual([2, 3]);
  });
});
