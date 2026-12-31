import type { TradeCategory } from '@vitrio/site-schema';

/**
 * Notes d'inspiration par catégorie de métier, tirées des sites listés dans
 * `docs/inspirations.md` par la commande `/inspirations` (jamais écrites à la main sans mettre
 * la liste à jour). Transmises à l'IA avec la fiche du métier : idées de structure, de ton et
 * d'angle, formulées avec les sections et dispositions de Vitrio. Jamais d'adresse de site, de
 * nom d'entreprise ni de phrase recopiée. Vide : rien n'est ajouté au prompt.
 */
export const CATEGORY_INSPIRATIONS: Readonly<Record<TradeCategory, string>> = {
  batiment: '',
  beaute: '',
  sante: '',
  sport: '',
  commerce: '',
  restauration: '',
  services: '',
};

/** Longueur maximale d'une note : le prompt reste court, et la note reste relisible. */
export const INSPIRATION_MAX_LENGTH = 900;
