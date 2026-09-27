import { buckets, sourceShares } from './dashboard.service';

describe('buckets', () => {
  it('ne crée jamais de paquet vide (7 jours → 7 barres)', () => {
    const week = buckets([1, 2, 3, 4, 5, 6, 7]);
    expect(week).toHaveLength(7);
    expect(week.every((bucket) => bucket.length === 1)).toBe(true);
  });

  it('répartit 30 jours en 8 paquets consécutifs sans rien perdre', () => {
    const days = Array.from({ length: 30 }, (_, i) => i);
    const result = buckets(days);
    expect(result).toHaveLength(8);
    expect(result.flat()).toEqual(days);
  });
});

describe('sourceShares', () => {
  const day = (visitsBySource: Record<string, number>) => ({ visitsBySource });

  it('donne des parts entières dont la somme fait 100', () => {
    const shares = sourceShares([day({ GOOGLE_SEARCH: 1, GOOGLE_MAPS: 1, DIRECT: 1 })]);
    expect(shares.reduce((total, entry) => total + entry.share, 0)).toBe(100);
  });

  it('trie par visites décroissantes et place « Autres » en dernier', () => {
    const shares = sourceShares([day({ OTHER: 50, DIRECT: 10, GOOGLE_SEARCH: 40 })]);
    expect(shares.map((entry) => entry.source)).toEqual(['GOOGLE_SEARCH', 'DIRECT', 'OTHER']);
  });

  it('renvoie une liste vide sans visite', () => {
    expect(sourceShares([day({})])).toEqual([]);
  });
});
