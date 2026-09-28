/**
 * Parts en pourcentages entiers dont la somme fait 100 (méthode du plus grand reste) : les
 * barres et légendes ne tombent jamais à 99 % ou 101 %. Tableau de zéros si le total est nul.
 */
export function percentShares(values: readonly number[]): number[] {
  const total = values.reduce((sum, value) => sum + value, 0);
  if (total <= 0) return values.map(() => 0);
  const raw = values.map((value) => (value / total) * 100);
  const shares = raw.map(Math.floor);
  let rest = 100 - shares.reduce((a, b) => a + b, 0);
  for (const { index } of raw
    .map((value, index) => ({ index, remainder: value - Math.floor(value) }))
    .sort((a, b) => b.remainder - a.remainder)) {
    if (rest-- <= 0) break;
    shares[index] = (shares[index] ?? 0) + 1;
  }
  return shares;
}
