import { type PlanId, type SiteColor, type SiteFont, stylePlan } from '@vitrio/shared-types';
import { type Composition, composableSections } from './composition';
import type { TradeId } from './trades';

/**
 * Modèles de sites (étapes 21 et 25) : compositions prêtes, présentées sur la landing
 * (`/modeles`). Optionnels : sans modèle, l'IA compose le site (étape 20). Un modèle choisi est
 * gardé dans les réponses de l'inscription (`model`) et impose sa composition, adaptée au
 * métier ; l'IA ne rédige alors que les textes. Chaque modèle a son style (identité visuelle) :
 * la formule d'un modèle est celle de son style (`stylePlan`).
 */
export interface SiteModel {
  id: string;
  name: string;
  /** Une phrase pour la galerie. */
  description: string;
  /** Métiers conseillés (filtre de la galerie). */
  trades: readonly TradeId[];
  composition: Composition;
  primaryColor: SiteColor;
  font: SiteFont;
  /** Site d'exemple : métier et nom de l'entreprise fictive. */
  sample: { trade: TradeId; name: string; city: string };
}

export const SITE_MODELS = [
  // --- Essentiel : une page, l'essentiel bien présenté.
  {
    id: 'socle',
    name: 'Socle',
    description: 'Franc et solide, l’appel toujours en vue. Pour le bâtiment et les dépannages.',
    trades: [
      'plombier',
      'electricien',
      'chauffagiste',
      'serrurier',
      'macon',
      'couvreur',
      'multiservice',
      'garagiste',
      'demenageur',
      'nettoyage',
    ],
    composition: {
      style: 'SOCLE',
      hero: 'split',
      sections: [
        { type: 'services', variant: 'cards' },
        { type: 'emergency', variant: 'banner' },
        { type: 'reviews', variant: 'cards' },
        { type: 'gallery', variant: 'grid' },
        { type: 'area', variant: 'chips' },
        { type: 'contact', variant: 'split' },
      ],
      pages: [],
    },
    primaryColor: '#0F172A',
    font: 'CONDENSED',
    sample: { trade: 'plombier', name: 'Plomberie Morel', city: 'Tours' },
  },
  {
    id: 'eclat',
    name: 'Éclat',
    description: 'Doux et soigné, en courbes et en italiques. Pour la beauté et le bien-être.',
    trades: [
      'coiffeur',
      'estheticienne',
      'barbier',
      'onglerie',
      'masseur',
      'fleuriste',
      'boulangerie',
      'cafe',
    ],
    composition: {
      style: 'ECLAT',
      hero: 'split',
      sections: [
        { type: 'services', variant: 'list' },
        { type: 'gallery', variant: 'featured' },
        { type: 'reviews', variant: 'highlight' },
        { type: 'contact', variant: 'centered' },
      ],
      pages: [],
    },
    primaryColor: '#BE123C',
    font: 'EDITORIAL',
    sample: { trade: 'coiffeur', name: 'Salon Camille', city: 'Nantes' },
  },
  {
    id: 'clair',
    name: 'Clair',
    description: 'Aéré et apaisant, chaque information à sa place. Pour la santé et le conseil.',
    trades: [
      'kinesitherapeute',
      'osteopathe',
      'infirmier',
      'psychologue',
      'dieteticien',
      'sophrologue',
      'podologue',
      'yoga',
      'comptable',
    ],
    composition: {
      style: 'CLAIR',
      hero: 'split',
      sections: [
        { type: 'services', variant: 'list' },
        { type: 'reviews', variant: 'cards' },
        { type: 'area', variant: 'split' },
        { type: 'contact', variant: 'split' },
      ],
      pages: [],
    },
    primaryColor: '#0B3B33',
    font: 'MODERN',
    sample: { trade: 'osteopathe', name: 'Cabinet Durieux', city: 'Rennes' },
  },
  // --- Pro : plusieurs pages, une mise en page plus travaillée. Les services restent sur
  // l'accueil ; une page sans contenu (galerie vide au départ) n'est pas affichée.
  {
    id: 'editorial',
    name: 'Éditorial',
    description: 'Façon magazine, sections numérotées. Pour le conseil et les services.',
    trades: ['comptable', 'informaticien', 'autoecole', 'coach', 'psychologue', 'autre'],
    composition: {
      style: 'EDITORIAL',
      hero: 'centered',
      sections: [
        { type: 'services', variant: 'alternating' },
        { type: 'reviews', variant: 'highlight' },
        { type: 'area', variant: 'split' },
        { type: 'contact', variant: 'split' },
      ],
      pages: [
        {
          slug: 'zone-d-intervention',
          title: 'Zone d’intervention',
          description: 'Les communes où nous intervenons.',
          sections: ['area'],
        },
      ],
    },
    primaryColor: '#0F172A',
    font: 'ELEGANT',
    sample: { trade: 'informaticien', name: 'Mercier Informatique', city: 'Lyon' },
  },
  {
    id: 'noir',
    name: 'Atelier noir',
    description: 'Sombre et graphique, les réalisations en grand. Pour les artisans du beau.',
    trades: [
      'menuisier',
      'charpentier',
      'cuisiniste',
      'peintre',
      'carreleur',
      'tatoueur',
      'garagiste',
    ],
    composition: {
      style: 'NOIR',
      hero: 'photo',
      sections: [
        { type: 'services', variant: 'alternating' },
        { type: 'gallery', variant: 'featured' },
        { type: 'reviews', variant: 'highlight' },
        { type: 'area', variant: 'chips' },
        { type: 'contact', variant: 'split' },
      ],
      pages: [
        {
          slug: 'realisations',
          title: 'Nos réalisations',
          description: 'Nos derniers chantiers, en photos.',
          sections: ['gallery'],
        },
      ],
    },
    primaryColor: '#B45309',
    font: 'GROTESK',
    sample: { trade: 'menuisier', name: 'Atelier Lambert', city: 'Angers' },
  },
  {
    id: 'bistrot',
    name: 'Bistrot',
    description: 'L’esprit d’une carte de restaurant. Pour les commerces de bouche.',
    trades: [
      'restaurant',
      'cafe',
      'traiteur',
      'foodtruck',
      'boulangerie',
      'boucherie',
      'caviste',
      'fleuriste',
    ],
    composition: {
      style: 'BISTROT',
      hero: 'photo',
      sections: [
        { type: 'services', variant: 'alternating' },
        { type: 'gallery', variant: 'featured' },
        { type: 'reviews', variant: 'highlight' },
        { type: 'contact', variant: 'split' },
      ],
      pages: [
        {
          slug: 'galerie',
          title: 'Galerie',
          description: 'La maison et nos assiettes, en images.',
          sections: ['gallery'],
        },
      ],
    },
    primaryColor: '#0B3B33',
    font: 'ELEGANT',
    sample: { trade: 'restaurant', name: 'Le Petit Comptoir', city: 'Lyon' },
  },
  // --- Premium : des identités signature, pensées pour se démarquer.
  {
    id: 'prestige',
    name: 'Prestige',
    description: 'Luxe discret, fond nuit et accents dorés. Pour une clientèle exigeante.',
    trades: ['estheticienne', 'coiffeur', 'barbier', 'masseur', 'cuisiniste', 'caviste'],
    composition: {
      style: 'PRESTIGE',
      hero: 'photo',
      sections: [
        { type: 'services', variant: 'list' },
        { type: 'gallery', variant: 'featured' },
        { type: 'reviews', variant: 'highlight' },
        { type: 'contact', variant: 'centered' },
      ],
      pages: [
        {
          slug: 'galerie',
          title: 'Galerie',
          description: 'L’univers de la maison, en images.',
          sections: ['gallery'],
        },
      ],
    },
    primaryColor: '#0F172A',
    font: 'LUXE',
    sample: { trade: 'estheticienne', name: 'Maison Aurore', city: 'Bordeaux' },
  },
  {
    id: 'galerie',
    name: 'Galerie',
    description: 'Photos plein cadre, noir et blanc, mise en page ample. Pour les créatifs.',
    trades: ['photographe', 'tatoueur', 'paysagiste', 'peintre', 'fleuriste', 'autre'],
    composition: {
      style: 'GALERIE',
      hero: 'photo',
      sections: [
        { type: 'gallery', variant: 'featured' },
        { type: 'services', variant: 'cards' },
        { type: 'reviews', variant: 'highlight' },
        { type: 'contact', variant: 'centered' },
      ],
      pages: [
        {
          slug: 'portfolio',
          title: 'Portfolio',
          description: 'Une sélection de nos travaux.',
          sections: ['gallery'],
        },
      ],
    },
    primaryColor: '#0F172A',
    font: 'EDITORIAL',
    sample: { trade: 'photographe', name: 'Studio Lumen', city: 'Bordeaux' },
  },
  {
    id: 'horizon',
    name: 'Horizon',
    description: 'Typographie XXL et dégradés, plein d’énergie. Pour le sport et les services.',
    trades: [
      'coach',
      'yoga',
      'autoecole',
      'demenageur',
      'nettoyage',
      'toiletteur',
      'informaticien',
    ],
    composition: {
      style: 'HORIZON',
      hero: 'centered',
      sections: [
        { type: 'services', variant: 'cards' },
        { type: 'reviews', variant: 'highlight' },
        { type: 'gallery', variant: 'grid' },
        { type: 'area', variant: 'chips' },
        { type: 'contact', variant: 'split' },
      ],
      pages: [
        {
          slug: 'realisations',
          title: 'En images',
          description: 'Nos séances et nos réalisations, en photos.',
          sections: ['gallery'],
        },
      ],
    },
    primaryColor: '#6D28D9',
    font: 'DISPLAY',
    sample: { trade: 'coach', name: 'Move Studio', city: 'Marseille' },
  },
] as const satisfies readonly SiteModel[];

export type SiteModelId = (typeof SITE_MODELS)[number]['id'];
export const SITE_MODEL_IDS = SITE_MODELS.map((model) => model.id) as [
  SiteModelId,
  ...SiteModelId[],
];

/** Sous-domaine des sites d'exemple : `modele-<id>.<SITES_BASE_DOMAIN>` (réservé aux modèles). */
export const MODEL_HOST_PREFIX = 'modele-';

/** Formule la moins chère qui donne ce modèle (celle de son style). */
export function modelPlan(model: SiteModel): PlanId {
  return stylePlan(model.composition.style);
}

export function siteModel(id: string | null | undefined): SiteModel | null {
  return SITE_MODELS.find((model) => model.id === id) ?? null;
}

/**
 * Composition d'un modèle adaptée à un métier : sections que ce métier n'a pas retirées (un
 * modèle de dépannage choisi par un coiffeur n'a pas de zone d'intervention), pages sans ces
 * sections, et au moins une section gardée sur l'accueil.
 */
export function modelComposition(model: SiteModel, trade: string, emergency: boolean): Composition {
  const allowed = composableSections(trade, emergency);
  const sections = model.composition.sections.filter((section) => allowed.includes(section.type));
  const kept = new Set(sections.map((section) => section.type));
  let pages = model.composition.pages
    .map((page) => ({ ...page, sections: page.sections.filter((type) => kept.has(type)) }))
    .filter((page) => page.sections.length > 0);
  const onPages = new Set(pages.flatMap((page) => page.sections));
  if (sections.every((section) => onPages.has(section.type))) pages = [];
  return { ...model.composition, sections: [...sections], pages };
}
