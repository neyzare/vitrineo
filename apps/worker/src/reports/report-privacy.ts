/**
 * Protection de ce qui part vers l'IA : coordonnées masquées, et balises neutralisées pour
 * qu'un texte venu de l'extérieur (recherche Google, avis) ne puisse pas fermer le bloc de
 * données du prompt et se faire passer pour une consigne.
 */

/** Coordonnées qu'aucun texte transmis ou rédigé ne doit contenir. */
const CONTACT_PATTERNS = [
  /[\w.+-]+@[\w-]+\.[\w.-]+/g,
  /(?:\+33|0)\s*[1-9](?:[\s.-]*\d{2}){4}/g,
  /https?:\/\/\S+|www\.\S+/gi,
];

export function containsContact(value: string): boolean {
  return CONTACT_PATTERNS.some((pattern) => {
    pattern.lastIndex = 0;
    return pattern.test(value);
  });
}

export function maskContacts(value: string): string {
  return CONTACT_PATTERNS.reduce(
    (text, pattern) => text.replace(pattern, '[coordonnée retirée]'),
    value,
  );
}

/** Texte d'un tiers dans un bloc délimité : `<` et `>` remplacés, coordonnées masquées. */
export function neutralize(value: string): string {
  return maskContacts(value).replaceAll('<', '‹').replaceAll('>', '›');
}

/** JSON dans un bloc délimité : `<` et `>` échappés (`<`), le bloc ne peut être fermé. */
export function promptJson(value: unknown): string {
  return JSON.stringify(value, null, 2).replaceAll('<', '\\u003c').replaceAll('>', '\\u003e');
}

/** Recherche Google transmissible : courte, imprimable, sans coordonnée. */
export function safeQuery(query: string): boolean {
  return (
    query.length <= 80 && /^[\p{L}\p{N}\p{Zs}'’\-.&]+$/u.test(query) && !containsContact(query)
  );
}
