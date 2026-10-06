import type { SiteColor, SiteFont } from '@vitrio/shared-types';
import { type Composition, composableSections } from './composition';
import type { TradeId } from './trades';

/**
 * Modèles de sites (étape 21) : compositions prêtes, présentées sur la landing (`/modeles`).
 * Optionnels : sans modèle, l'IA compose le site (étape 20). Un modèle choisi est gardé dans
 * les réponses de l'inscription (`model`) et impose sa composition, adaptée au métier ; l'IA
 * ne rédige alors que les textes.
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
  {
    id: 'atelier',
    name: 'Atelier',
    description: 'Direct et rassurant, bouton d’appel toujours visible. Pour les dépannages.',
    trades: ['plombier', 'electricien', 'chauffagiste'],
    composition: {
      style: 'MODERN',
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
    primaryColor: '#0B3B33',
    font: 'MODERN',
    sample: { trade: 'plombier', name: 'Plomberie Morel', city: 'Tours' },
  },
  {
    id: 'chantier',
    name: 'Chantier',
    description: 'Grandes photos et réalisations en avant. Pour les métiers qui se montrent.',
    trades: ['menuisier', 'peintre', 'paysagiste'],
    composition: {
      style: 'MODERN',
      hero: 'photo',
      sections: [
        { type: 'services', variant: 'alternating' },
        { type: 'gallery', variant: 'featured' },
        { type: 'reviews', variant: 'highlight' },
        { type: 'area', variant: 'split' },
        { type: 'contact', variant: 'centered' },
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
    primaryColor: '#1D4ED8',
    font: 'MODERN',
    sample: { trade: 'menuisier', name: 'Menuiserie Lambert', city: 'Angers' },
  },
  {
    id: 'cocon',
    name: 'Cocon',
    description: 'Doux et chaleureux, prise de rendez-vous centrale. Pour la beauté.',
    trades: ['coiffeur', 'estheticienne'],
    composition: {
      style: 'WARM',
      hero: 'centered',
      sections: [
        { type: 'services', variant: 'list' },
        { type: 'reviews', variant: 'highlight' },
        { type: 'gallery', variant: 'featured' },
        { type: 'contact', variant: 'centered' },
      ],
      pages: [],
    },
    primaryColor: '#BE123C',
    font: 'ROUNDED',
    sample: { trade: 'coiffeur', name: 'Salon Camille', city: 'Nantes' },
  },
  {
    id: 'cabinet',
    name: 'Cabinet',
    description: 'Sobre et posé, informations claires. Pour la santé et le conseil.',
    trades: ['kinesitherapeute', 'osteopathe', 'coach'],
    composition: {
      style: 'CLASSIC',
      hero: 'centered',
      sections: [
        { type: 'services', variant: 'list' },
        { type: 'reviews', variant: 'cards' },
        { type: 'area', variant: 'split' },
        { type: 'contact', variant: 'split' },
      ],
      pages: [],
    },
    primaryColor: '#0F172A',
    font: 'ELEGANT',
    sample: { trade: 'osteopathe', name: 'Cabinet Durieux', city: 'Rennes' },
  },
  {
    id: 'comptoir',
    name: 'Comptoir',
    description: 'Gourmand et accueillant, l’ambiance d’abord. Pour les commerces de bouche.',
    trades: ['restaurant', 'fleuriste'],
    composition: {
      style: 'WARM',
      hero: 'photo',
      sections: [
        { type: 'services', variant: 'alternating' },
        { type: 'gallery', variant: 'featured' },
        { type: 'reviews', variant: 'highlight' },
        { type: 'contact', variant: 'split' },
      ],
      pages: [],
    },
    primaryColor: '#B45309',
    font: 'ELEGANT',
    sample: { trade: 'restaurant', name: 'Le Petit Comptoir', city: 'Lyon' },
  },
  {
    id: 'studio',
    name: 'Studio',
    description: 'Épuré et élégant, le travail en vitrine. Pour les créatifs et les services.',
    trades: ['photographe', 'autre'],
    composition: {
      style: 'CLASSIC',
      hero: 'split',
      sections: [
        { type: 'gallery', variant: 'featured' },
        { type: 'services', variant: 'cards' },
        { type: 'reviews', variant: 'highlight' },
        { type: 'contact', variant: 'centered' },
      ],
      pages: [],
    },
    primaryColor: '#6D28D9',
    font: 'ELEGANT',
    sample: { trade: 'photographe', name: 'Studio Lumen', city: 'Bordeaux' },
  },
] as const satisfies readonly SiteModel[];

export type SiteModelId = (typeof SITE_MODELS)[number]['id'];
export const SITE_MODEL_IDS = SITE_MODELS.map((model) => model.id) as [
  SiteModelId,
  ...SiteModelId[],
];

/** Sous-domaine des sites d'exemple : `modele-<id>.<SITES_BASE_DOMAIN>` (réservé aux modèles). */
export const MODEL_HOST_PREFIX = 'modele-';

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
