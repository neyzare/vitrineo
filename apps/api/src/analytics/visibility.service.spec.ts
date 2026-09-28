import { googleKpis, searchRows } from './visibility.service';

const row = (query: string, impressions: number, clicks: number, position: number | null) => ({
  query,
  impressions,
  clicks,
  position,
});

describe('chiffres Google de l’écran Visibilité', () => {
  it('renvoie null sans aucune donnée Search Console', () => {
    expect(
      googleKpis([], [], { impressions: 0, clicks: 0 }, { impressions: 0, clicks: 0 }),
    ).toBeNull();
  });

  it('calcule totaux, taux de clic et position pondérée sur les mêmes recherches', () => {
    const kpis = googleKpis(
      [row('a', 300, 30, 2), row('b', 100, 2, 10)],
      [row('a', 200, 10, 4), row('b', 200, 2, 12)],
      { impressions: 400, clicks: 32 },
      { impressions: 1400, clicks: 62 },
    );
    expect(kpis).toMatchObject({
      impressions: { value: 400, previous: 1400 },
      clicks: { value: 32, previous: 62 },
      ctr: { value: 8, previous: 4.4 },
      // (2×300 + 10×100) / 400 = 4 ; avant, sur a et b seulement : (4×200 + 12×200) / 400 = 8.
      position: { value: 4, previous: 8 },
      positionQueries: 2,
    });
  });

  it('donne les places gagnées ou perdues, et « nouvelle » sans période précédente', () => {
    expect(
      searchRows(
        [row('a', 100, 5, 4.2), row('b', 50, 1, 9), row('c', 10, 0, 3)],
        [row('a', 90, 4, 6.2), row('b', 40, 1, 8)],
      ),
    ).toEqual([
      { query: 'a', impressions: 100, clicks: 5, ctr: 5, position: 4.2, positionChange: 2 },
      { query: 'b', impressions: 50, clicks: 1, ctr: 2, position: 9, positionChange: -1 },
      { query: 'c', impressions: 10, clicks: 0, ctr: 0, position: 3, positionChange: null },
    ]);
  });

  it('ne donne aucune évolution sans données sur la période précédente', () => {
    expect(searchRows([row('a', 100, 5, 4.2)], [], false)[0]?.positionChange).toBeNull();
  });
});
