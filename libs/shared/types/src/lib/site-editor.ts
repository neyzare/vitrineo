/**
 * Contrats de l'éditeur « Mon site » (`/sites/:siteId/content/*`) et de l'envoi de photos
 * (`/sites/:siteId/media/*`). Le contenu est typé par `TContent` (`SiteContent` de
 * `@weboria/site-schema` côté dashboard), validé par `siteContentSchema` côté API.
 */
import {
  type AiGenerationStatus,
  type MediaStatus,
  type SiteFont,
  type SiteStatus,
  SITE_STYLES,
  type SiteStyle,
} from './enums';
import { hasFeature, type PlanFeature, type PlanId, planFor } from './plans';
import type { IsoDateTime } from './models';

/** Couleurs proposées (maquette AppMonSite), toutes lisibles sous du texte blanc (AA). */
export const SITE_COLOR_PALETTE = [
  '#0B3B33',
  '#1D4ED8',
  '#B45309',
  '#6D28D9',
  '#BE123C',
  '#0F172A',
] as const;
export type SiteColor = (typeof SITE_COLOR_PALETTE)[number];

/** Nom de chaque couleur, lu par les lecteurs d'écran. */
export const SITE_COLOR_NAMES: Readonly<Record<SiteColor, string>> = {
  '#0B3B33': 'Vert sapin',
  '#1D4ED8': 'Bleu roi',
  '#B45309': 'Ambre',
  '#6D28D9': 'Violet',
  '#BE123C': 'Framboise',
  '#0F172A': 'Bleu nuit',
};

interface SiteStyleDetails {
  /** Nom du style (celui du modèle qui le porte). */
  label: string;
  /** Une phrase pour le choix du style. */
  description: string;
  /** Typographie proposée avec le style ; le client peut en choisir une autre. */
  font: SiteFont;
  /** Droit qui le débloque (`null` : toutes les formules). */
  feature: PlanFeature | null;
  /** Mini-aperçu du choix : fond, texte et bouton (couleurs fixes, ou celle du site). */
  preview: { background: string; ink: string; button: string };
}

/**
 * Identité visuelle de chaque style (étape 25), rendue par apps/sites/src/styles.css. Chaque
 * modèle porte son style : la formule d'un modèle est celle de son style.
 */
export const SITE_STYLE_DETAILS: Readonly<Record<SiteStyle, SiteStyleDetails>> = {
  MODERN: {
    label: 'Moderne',
    description: 'Net et rassurant, bouton d’appel très visible.',
    font: 'MODERN',
    feature: null,
    preview: { background: 'primary', ink: '#ffffff', button: '#f59e0b' },
  },
  CLASSIC: {
    label: 'Classique',
    description: 'Sobre et élégant, idéal pour les métiers de conseil.',
    font: 'ELEGANT',
    feature: null,
    preview: { background: '#1e293b', ink: '#ffffff', button: '#e2e8f0' },
  },
  WARM: {
    label: 'Chaleureux',
    description: 'Tons doux, parfait pour la beauté et le bien-être.',
    font: 'ROUNDED',
    feature: null,
    preview: { background: '#9a3412', ink: '#ffffff', button: '#fed7aa' },
  },
  SOCLE: {
    label: 'Socle',
    description: 'Solide et franc : angles droits, titres massifs, appel bien en vue.',
    font: 'CONDENSED',
    feature: null,
    preview: { background: '#18181b', ink: '#ffffff', button: '#facc15' },
  },
  ECLAT: {
    label: 'Éclat',
    description: 'Doux et soigné : tons poudrés, courbes, titres en italique.',
    font: 'EDITORIAL',
    feature: null,
    preview: { background: '#f6ebe6', ink: '#3d2a2e', button: 'primary' },
  },
  CLAIR: {
    label: 'Clair',
    description: 'Aéré et apaisant : beaucoup de blanc, filets fins, informations nettes.',
    font: 'MODERN',
    feature: null,
    preview: { background: '#f3f8f8', ink: '#0f172a', button: 'primary' },
  },
  EDITORIAL: {
    label: 'Éditorial',
    description: 'Façon magazine : papier crème, grand serif, sections numérotées.',
    font: 'ELEGANT',
    feature: 'proModels',
    preview: { background: '#f4efe6', ink: '#1c1917', button: '#1c1917' },
  },
  NOIR: {
    label: 'Atelier noir',
    description: 'Sombre et graphique : grandes photos, étiquettes techniques.',
    font: 'GROTESK',
    feature: 'proModels',
    preview: { background: '#0c0c0d', ink: '#f5f5f4', button: '#f97316' },
  },
  BISTROT: {
    label: 'Bistrot',
    description: 'L’esprit d’une carte de restaurant : vert profond, crème, filets doubles.',
    font: 'ELEGANT',
    feature: 'proModels',
    preview: { background: '#14352a', ink: '#f6efdf', button: '#d9a441' },
  },
  PRESTIGE: {
    label: 'Prestige',
    description: 'Luxe discret : fond nuit, accents dorés, serif raffiné.',
    font: 'LUXE',
    feature: 'premiumModels',
    preview: { background: '#111014', ink: '#f3ead8', button: '#c8a96a' },
  },
  GALERIE: {
    label: 'Galerie',
    description: 'Le travail en grand : photos plein cadre, noir et blanc, mise en page ample.',
    font: 'EDITORIAL',
    feature: 'premiumModels',
    preview: { background: '#ffffff', ink: '#0a0a0a', button: '#0a0a0a' },
  },
  HORIZON: {
    label: 'Horizon',
    description: 'Énergique : typographie XXL, dégradés, effets de profondeur.',
    font: 'DISPLAY',
    feature: 'premiumModels',
    preview: { background: 'gradient', ink: '#ffffff', button: '#ffffff' },
  },
};

/** Libellé de chaque style (éditeur, récapitulatifs). */
export const SITE_STYLE_LABELS: Readonly<Record<SiteStyle, string>> = Object.fromEntries(
  Object.entries(SITE_STYLE_DETAILS).map(([style, details]) => [style, details.label]),
) as Record<SiteStyle, string>;

/**
 * Styles rendus par apps/sites. Ne jamais en retirer : publier ou restaurer une version qui
 * l'utilise serait refusé.
 */
export const AVAILABLE_SITE_STYLES: readonly SiteStyle[] = SITE_STYLES;

/** Styles proposés au choix (ceux des modèles), par formule ; les anciens restent rendus. */
export const OFFERED_SITE_STYLES: readonly SiteStyle[] = [
  'SOCLE',
  'ECLAT',
  'CLAIR',
  'EDITORIAL',
  'NOIR',
  'BISTROT',
  'PRESTIGE',
  'GALERIE',
  'HORIZON',
];

/** Typographie proposée avec chaque style ; le client peut en choisir une autre. */
export const STYLE_DEFAULT_FONTS: Readonly<Record<SiteStyle, SiteFont>> = Object.fromEntries(
  Object.entries(SITE_STYLE_DETAILS).map(([style, details]) => [style, details.font]),
) as Record<SiteStyle, SiteFont>;

/** Le style est-il compris dans cette formule ? (Formule inconnue : styles Essentiel.) */
export function styleAllowed(style: SiteStyle, plan: PlanId | null): boolean {
  const feature = SITE_STYLE_DETAILS[style].feature;
  return !feature || hasFeature(plan, feature);
}

/** Formule la moins chère qui donne ce style. */
export function stylePlan(style: SiteStyle): PlanId {
  const feature = SITE_STYLE_DETAILS[style].feature;
  return feature ? planFor(feature) : 'essentiel';
}

/** Versions publiées gardées dans l'historique (les plus anciennes sont supprimées). */
export const SITE_VERSIONS_KEPT = 30;

/** Contenu et apparence d'une version. */
export interface SiteVersionState<TContent = unknown> {
  content: TContent;
  primaryColor: string;
  style: SiteStyle;
}

export interface EditorDraft<TContent = unknown> extends SiteVersionState<TContent> {
  /**
   * Révision du brouillon enregistré, à renvoyer à chaque enregistrement (verrou optimiste).
   * 0 : pas encore de brouillon, l'éditeur part de la version en ligne.
   */
  revision: number;
  updatedAt: IsoDateTime | null;
}

export interface EditorPublished<TContent = unknown> extends SiteVersionState<TContent> {
  version: number;
  publishedAt: IsoDateTime;
}

/** Badges d'état de l'éditeur. */
export interface SiteEditorStatus {
  siteStatus: SiteStatus;
  /** Site servi au public : actif, publié, avec un domaine actif. */
  online: boolean;
  /** Domaine principal actif (certificat en place), affiché dans la barre de l'aperçu. */
  primaryHost: string | null;
  /** Certificat HTTPS en place sur le domaine principal. */
  sslActive: boolean;
}

/** `GET /sites/:siteId/content` : tout ce qu'il faut pour ouvrir l'éditeur. */
export interface SiteEditorResponse<TContent = unknown> {
  draft: EditorDraft<TContent>;
  published: EditorPublished<TContent> | null;
  status: SiteEditorStatus;
  /** Envoi de photos disponible (stockage configuré). */
  uploadsEnabled: boolean;
  /**
   * Photos d'ambiance du métier (étape 22), proposées pour l'en-tête et les services, jamais
   * pour la galerie ; vide sans stockage configuré.
   */
  stockPhotos: readonly { url: string; alt: string; width: number; height: number }[];
  /** Métier du site (pages par ville simples, sans IA). */
  trade: string;
}

/** `PUT /sites/:siteId/content/draft` (enregistrement automatique). */
export interface SaveDraftRequest<TContent = unknown> extends SiteVersionState<TContent> {
  revision: number;
}

export interface SaveDraftResponse {
  revision: number;
  updatedAt: IsoDateTime;
}

/** `POST /sites/:siteId/content/publish` : publie le brouillon dans la révision vue. */
export interface PublishRequest {
  revision: number;
}

export interface PublishResponse {
  version: number;
  publishedAt: IsoDateTime;
}

export interface SiteVersionSummary {
  version: number;
  status: 'PUBLISHED' | 'ARCHIVED';
  publishedAt: IsoDateTime;
  restoredFromVersion: number | null;
}

/** `GET /sites/:siteId/content/versions`, la plus récente d'abord. */
export interface SiteVersionsResponse {
  items: SiteVersionSummary[];
}

/** `POST /sites/:siteId/content/preview` : lien signé de l'aperçu du brouillon. */
export interface PreviewLinkResponse {
  url: string;
  expiresAt: IsoDateTime;
}

/** Codes d'erreur de l'éditeur (champ `code` des réponses 409). */
export const SITE_EDITOR_ERRORS = {
  /** Le brouillon a été enregistré ou publié ailleurs (autre onglet) : recharger. */
  staleDraft: 'STALE_DRAFT',
  nothingToPublish: 'NOTHING_TO_PUBLISH',
} as const;

// ---------------------------------------------------------------------------
// Photos
// ---------------------------------------------------------------------------

export const MEDIA_UPLOAD_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type MediaUploadType = (typeof MEDIA_UPLOAD_TYPES)[number];

/** Taille maximale d'une photo envoyée (10 Mo). */
export const MEDIA_MAX_BYTES = 10 * 1024 * 1024;

/** Envois de photos acceptés par site et par heure. */
export const MEDIA_UPLOADS_PER_HOUR = 60;

/** `POST /sites/:siteId/media` : demande d'envoi d'une photo. */
export interface CreateMediaUploadRequest {
  contentType: MediaUploadType;
  size: number;
}

/** Formulaire présigné : le navigateur envoie le fichier directement au stockage. */
export interface MediaUploadResponse {
  mediaId: string;
  upload: { url: string; fields: Record<string, string> };
  expiresAt: IsoDateTime;
}

/** `GET /sites/:siteId/media/:mediaId` et réponse de la confirmation d'envoi. */
export interface MediaResponse {
  id: string;
  status: MediaStatus;
  /** Image traitée (READY). */
  url: string | null;
  width: number | null;
  height: number | null;
}

/** Rédaction des pages par ville demandée depuis l'éditeur (Premium). */
export interface CityPagesGenerationRequest {
  /** Villes à rédiger (1 à 10), en plus de celles déjà rédigées. */
  cities: string[];
}

/**
 * État d'une rédaction de pages par ville (suivie par polling). `pages` : rédigées, à verser
 * dans le brouillon par l'éditeur (`TPage` : `CityPage` de `@weboria/site-schema`).
 */
export interface CityPagesGenerationResponse<TPage = unknown> {
  id: string;
  status: AiGenerationStatus;
  pages: TPage[] | null;
  /** Rédactions encore possibles aujourd'hui pour ce site. */
  remainingToday: number;
}
