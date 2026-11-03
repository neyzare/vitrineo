import { slugify } from '@weboria/site-schema';

/** Noms proposés au plus par recherche (chaque nom interroge le registrar). */
export const MAX_SUGGESTIONS = 8;

/**
 * Noms à proposer pour une recherche : le nom saisi sur chaque extension, puis des variantes
 * sur la première (mots inversés, ville ajoutée). Un nom complet saisi (`martin.fr`) passe en
 * tête. Libellés de 63 caractères au plus, sans doublon.
 */
export function domainCandidates(
  query: string,
  tlds: readonly string[],
  context: { city?: string | null } = {},
): string[] {
  const [firstTld] = tlds;
  if (!firstTld) return [];
  const trimmed = query.trim().toLowerCase();
  const exact = /^[^.\s]+\.([a-z]{2,63})$/.exec(trimmed);
  const label = slugify(exact ? trimmed.slice(0, -exact[1].length - 1) : trimmed);
  if (label.length < 2) return [];

  const names: string[] = [];
  const add = (name: string, tld = firstTld) => {
    if (name.length >= 2 && name.length <= 63) names.push(`${name}.${tld}`);
  };
  if (exact?.[1]) add(label, exact[1]);
  for (const tld of tlds) add(label, tld);
  const words = label.split('-');
  if (words.length > 1) add([...words.slice(1), words[0]].join('-'));
  const city = slugify(context.city ?? '');
  if (city && !label.includes(city)) add(`${label}-${city}`);
  if (words.length > 1) add(words.join(''));
  return [...new Set(names)].slice(0, MAX_SUGGESTIONS);
}
