import { z } from 'zod';
import {
  sectionSchema,
  type SectionType,
  type SiteContent,
  siteContentSchema,
} from './site-content.schema';
import { COMPOSABLE_SECTIONS, type ComposableSection, ONBOARDING_SECTION_IDS } from './composition';
import { pagesFor } from './pages';

/**
 * Règles de l'éditeur « Mon site », partagées par le dashboard (affichage) et l'API
 * (enregistrement, publication).
 */

/** Libellé d'une section dans l'éditeur (maquette AppMonSite). */
export const SECTION_LABELS: Readonly<Record<SectionType, string>> = {
  hero: 'En-tête et bouton d’appel',
  services: 'Nos services',
  emergency: 'Urgences 7j/7',
  gallery: 'Réalisations',
  reviews: 'Avis Google',
  area: 'Zone d’intervention',
  contact: 'Contact et devis',
  about: 'À propos',
  benefits: 'Vos atouts',
  process: 'Comment ça se passe',
  faq: 'Questions fréquentes',
  legal: 'Mentions légales et RGPD',
};

/** Dispositions décrites en clair (maquette SiteDispositions), par `type:variant`. */
export const VARIANT_LABELS: Readonly<Record<string, string>> = {
  'hero:split': 'texte et photo côte à côte',
  'hero:photo': 'photo en plein écran',
  'hero:centered': 'texte centré',
  'services:cards': 'en cartes',
  'services:list': 'en liste',
  'services:alternating': 'texte et photo en alternance',
  'gallery:grid': 'en grille',
  'gallery:featured': 'une photo mise en avant',
  'reviews:cards': 'en cartes',
  'reviews:highlight': 'un avis mis en avant',
  'area:chips': 'communes en pastilles',
  'area:split': 'communes en colonnes',
  'contact:split': 'coordonnées et formulaire',
  'contact:centered': 'formulaire centré',
  'about:text': 'texte seul',
  'about:split': 'texte et photo côte à côte',
  'benefits:cards': 'en cartes',
  'benefits:list': 'en liste',
};

/** Champs de `business` annoncés à part ; les autres forment les « Coordonnées ». */
const IDENTITY_FIELDS: readonly string[] = ['name', 'phone', 'hours', 'hoursNote'];

/** État éditable d'un site : contenu et apparence, versionnés ensemble. */
export interface SiteDraft {
  content: SiteContent;
  primaryColor: string;
  style: string;
}

/**
 * Modifications du brouillon par rapport à la version en ligne, en libellés lisibles
 * (« Nos services », « Couleur principale »), dans l'ordre de l'éditeur. Tout est une
 * modification quand rien n'est encore en ligne.
 */
export function draftChanges(published: SiteDraft | null, draft: SiteDraft): string[] {
  if (!published) return ['Première publication'];
  const before = published.content;
  const after = draft.content;
  const changes: string[] = [];

  const order = (content: SiteContent) => content.sections.map((section) => section.id);
  if (!deepEqual(order(before), order(after))) changes.push('Ordre des sections');
  for (const section of after.sections) {
    const previous = before.sections.find((candidate) => candidate.id === section.id);
    if (!deepEqual(previous, section)) changes.push(SECTION_LABELS[section.type]);
  }
  for (const section of before.sections) {
    if (!after.sections.some((candidate) => candidate.id === section.id)) {
      changes.push(`${SECTION_LABELS[section.type]} (retirée)`);
    }
  }

  const business = (content: SiteContent) => content.business;
  if (business(before).name !== business(after).name) changes.push('Nom affiché');
  if (business(before).phone !== business(after).phone) changes.push('Téléphone');
  if (
    !deepEqual(business(before).hours, business(after).hours) ||
    business(before).hoursNote !== business(after).hoursNote
  ) {
    changes.push('Horaires');
  }
  const coordinates = (content: SiteContent) =>
    Object.fromEntries(
      Object.entries(business(content)).filter(([key]) => !IDENTITY_FIELDS.includes(key)),
    );
  if (!deepEqual(coordinates(before), coordinates(after))) changes.push('Coordonnées');
  if (!deepEqual(before.seo, after.seo)) changes.push('Référencement');
  if (!deepEqual(before.pages, after.pages)) changes.push('Pages');
  if (published.primaryColor.toLowerCase() !== draft.primaryColor.toLowerCase()) {
    changes.push('Couleur principale');
  }
  if (published.style !== draft.style) changes.push('Style');
  return changes;
}

/**
 * Erreurs de validation d'un contenu, par chemin de champ (`sections.1.items.0.title`), avec
 * le premier message de chaque champ. Vide quand le contenu est valide.
 */
export function contentIssues(data: unknown): Record<string, string> {
  return schemaIssues(siteContentSchema, data);
}

/** Erreurs de validation par chemin de champ, pour n'importe quel schéma (onboarding). */
export function schemaIssues(schema: z.ZodType, data: unknown): Record<string, string> {
  const result = schema.safeParse(data);
  if (result.success) return {};
  const issues: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const path = issue.path.map(String).join('.');
    issues[path] ??= issueMessage(issue);
  }
  return issues;
}

/** Messages en français pour les règles génériques (longueur, champ vide). */
function issueMessage(issue: z.core.$ZodIssue): string {
  if (issue.code === 'too_small' && issue.origin === 'string') {
    return 'Ce champ est obligatoire.';
  }
  if (issue.code === 'too_big' && issue.origin === 'string') {
    return `${String(issue.maximum)} caractères au maximum.`;
  }
  if (issue.code === 'too_small' && issue.origin === 'array') {
    return `${String(issue.minimum)} élément(s) au minimum.`;
  }
  if (issue.code === 'too_big' && issue.origin === 'array') {
    return `${String(issue.maximum)} éléments au maximum.`;
  }
  if (issue.code === 'invalid_format' && issue.format === 'email') {
    return 'Adresse e-mail invalide.';
  }
  return issue.message;
}

/** Égalité profonde de valeurs JSON, indépendante de l'ordre des clés (jsonb le change). */
export function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) {
    return false;
  }
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((value, index) => deepEqual(value, b[index]));
  }
  const left = definedEntries(a as Record<string, unknown>);
  const right = definedEntries(b as Record<string, unknown>);
  return (
    left.length === right.length &&
    left.every(([key, value]) => deepEqual(value, (b as Record<string, unknown>)[key]))
  );
}

/** Une clé à `undefined` équivaut à une clé absente (JSON ne garde pas `undefined`). */
function definedEntries(value: Record<string, unknown>): [string, unknown][] {
  return Object.entries(value).filter(([, entry]) => entry !== undefined);
}

/**
 * Structure d'un site (éditeur avancé, Premium, étape 23) : sections présentes, leur ordre et
 * leur disposition, et les pages. Le reste (textes, photos, affichage ou masquage d'une
 * section) se modifie avec toutes les formules.
 */
export function siteStructure(content: SiteContent) {
  return {
    sections: content.sections.map(({ id, type, variant }) => ({ id, type, variant })),
    // Titres et descriptions des pages : des textes, modifiables avec toutes les formules.
    pages: content.pages.map(({ slug, sections }) => ({ slug, sections })),
  };
}

export function structureChanged(before: SiteContent, after: SiteContent): boolean {
  return !deepEqual(siteStructure(before), siteStructure(after));
}

/** Sections jamais supprimables : l'en-tête (appel principal) et les mentions légales. */
export const FIXED_SECTIONS: readonly SectionType[] = ['hero', 'legal'];

/**
 * Garde-fous d'une structure, au-delà du schéma (qui impose déjà les mentions légales) :
 * l'en-tête en premier (il porte le titre principal et l'appel), les mentions légales en
 * dernier, et le formulaire de contact quand la formule inclut les prospects.
 */
export function structureIssues(content: SiteContent, options: { leads: boolean }): string[] {
  const types = new Set(content.sections.map((section) => section.type));
  const issues: string[] = [];
  if (content.sections[0]?.type !== 'hero') issues.push('L’en-tête reste en haut de la page.');
  if (content.sections.at(-1)?.type !== 'legal') {
    issues.push('Les mentions légales restent en bas de la page.');
  }
  if (options.leads && !types.has('contact')) {
    issues.push('Le formulaire de contact est obligatoire : il reçoit vos demandes de devis.');
  }
  return issues;
}

/** Retire une section, et des pages qui l'affichaient (une page vide disparaît). */
export function removeSection(content: SiteContent, id: string): SiteContent {
  const without = { ...content, sections: content.sections.filter((s) => s.id !== id) };
  return { ...without, pages: pagesFor(content, without) };
}

/** Sections qu'on peut encore ajouter à ce contenu (une seule par type). */
export function addableSections(content: SiteContent): ComposableSection[] {
  return COMPOSABLE_SECTIONS.filter((type) => !content.sections.some((s) => s.type === type));
}

/**
 * Ajoute une section avec des textes de départ, à modifier ensuite, juste avant les mentions
 * légales (toujours en dernier), dans sa disposition par défaut.
 */
export function addSection(content: SiteContent, type: ComposableSection): SiteContent {
  const section = sectionSchema.parse({
    id: ONBOARDING_SECTION_IDS[type],
    enabled: true,
    ...NEW_SECTIONS[type],
    type,
  });
  const legal = content.sections.findIndex((s) => s.type === 'legal');
  const at = legal < 0 ? content.sections.length : legal;
  return {
    ...content,
    sections: [...content.sections.slice(0, at), section, ...content.sections.slice(at)],
  };
}

const NEW_SECTIONS: Readonly<Record<ComposableSection, Record<string, unknown>>> = {
  services: {
    title: 'Nos services',
    items: [{ title: 'Votre service', description: 'Décrivez ce service en une ou deux phrases.' }],
  },
  emergency: {
    title: 'Une urgence ?',
    text: 'Appelez-nous : nous intervenons rapidement.',
  },
  gallery: { title: 'Nos réalisations', items: [] },
  reviews: { title: 'Ils nous font confiance', items: [] },
  area: { title: 'Zone d’intervention', cities: [] },
  contact: { title: 'Contactez-nous' },
  about: {
    title: 'À propos',
    text: 'Présentez-vous en quelques phrases : votre parcours, votre façon de travailler.',
  },
  benefits: {
    title: 'Pourquoi nous choisir',
    items: [{ title: 'Votre atout', text: 'Expliquez ce que vos clients y gagnent.' }],
  },
  process: {
    title: 'Comment ça se passe',
    steps: [{ title: 'Première étape', text: 'Décrivez cette étape en une ou deux phrases.' }],
  },
  faq: {
    title: 'Questions fréquentes',
    items: [{ question: 'Votre question ?', answer: 'Votre réponse, en quelques phrases.' }],
  },
};

/**
 * Place une section sur une page (`null` : l'accueil). Une page laissée sans section
 * disparaît (le schéma en exige au moins une).
 */
export function placeSection(
  content: SiteContent,
  sectionId: string,
  slug: string | null,
): SiteContent {
  const pages = content.pages
    .map((page) => ({
      ...page,
      sections:
        page.slug === slug
          ? [...page.sections.filter((id) => id !== sectionId), sectionId]
          : page.sections.filter((id) => id !== sectionId),
    }))
    .filter((page) => page.sections.length > 0);
  return { ...content, pages };
}
