/**
 * Contrats de l'éditeur « Mon site » (`/sites/:siteId/content/*`) et de l'envoi de photos
 * (`/sites/:siteId/media/*`). Le contenu est typé par `TContent` (`SiteContent` de
 * `@vitrio/site-schema` côté dashboard), validé par `siteContentSchema` côté API.
 */
import type { MediaStatus, SiteFont, SiteStatus, SiteStyle } from './enums';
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

export const SITE_STYLE_LABELS: Readonly<Record<SiteStyle, string>> = {
  MODERN: 'Artisan, moderne',
  CLASSIC: 'Artisan, classique',
  WARM: 'Artisan, chaleureux',
};

/**
 * Styles rendus par apps/sites (maquette SiteStyles). Ne jamais en retirer : publier ou
 * restaurer une version qui l'utilise serait refusé.
 */
export const AVAILABLE_SITE_STYLES: readonly SiteStyle[] = ['MODERN', 'CLASSIC', 'WARM'];

/** Typographie proposée avec chaque style ; le client peut en choisir une autre. */
export const STYLE_DEFAULT_FONTS: Readonly<Record<SiteStyle, SiteFont>> = {
  MODERN: 'MODERN',
  CLASSIC: 'ELEGANT',
  WARM: 'ROUNDED',
};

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
