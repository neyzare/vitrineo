import { axisTicks, toBars } from './audience-chart';

const point = (date: string, visits: number) => ({ date, visits, pageViews: visits * 2, leads: 0 });

describe('toBars', () => {
  it('marque les week-ends par jour', () => {
    // 26 septembre 2026 : samedi.
    const bars = toBars(
      [point('2026-09-25', 3), point('2026-09-26', 1), point('2026-09-28', 4)],
      'visits',
      false,
    );
    expect(bars.map((bar) => bar.weekend)).toEqual([false, true, false]);
    expect(bars.map((bar) => bar.value)).toEqual([3, 1, 4]);
  });

  it('regroupe par semaine, la dernière semaine étant complète', () => {
    const days = Array.from({ length: 10 }, (_, i) =>
      point(`2026-09-${String(i + 1).padStart(2, '0')}`, 1),
    );
    expect(toBars(days, 'pageViews', true).map((bar) => bar.value)).toEqual([6, 14]);
  });

  it('affiche toujours la première et la dernière date', () => {
    expect([...axisTicks(30)]).toEqual([0, 7, 15, 22, 29]);
  });
});
