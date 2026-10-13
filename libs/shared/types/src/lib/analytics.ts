/**
 * Statistiques des sites clients : contrats de la collecte (script du site → serveur de rendu
 * → API interne) et de l'écran Visibilité. Par défaut anonymes (sans cookie, sans IP, sans
 * identifiant) ; avec le consentement du visiteur (bandeau), un identifiant aléatoire propre
 * au site permet la mesure avancée (visiteurs récurrents, rebond, campagnes).
 */
import type { DeviceType } from './enums';
import type { IsoDate, IsoDateTime } from './models';
import type { DashboardPeriod } from './dashboard';

/** Événements envoyés par le script des sites (FORM_SUBMIT est enregistré par l'API). */
export const SITE_EVENT_TYPES = [
  'PAGE_VIEW',
  'CALL_CLICK',
  'EMAIL_CLICK',
  'ENGAGEMENT',
  'FORM_START',
  'CONSENT_ACCEPT',
  'CONSENT_REFUSE',
] as const;
export type SiteEventType = (typeof SITE_EVENT_TYPES)[number];

export const ANALYTICS_LIMITS = {
  path: 200,
  referrer: 500,
  userAgent: 500,
  city: 80,
  /** Valeurs utm_* gardées. */
  campaign: 100,
  /** Temps passé retenu par envoi (au-delà : onglet oublié au premier plan). */
  engagedSecondsMax: 1800,
  /** Chemins et communes gardés par jour dans DailyStat ; le reste est regroupé sous « * ». */
  pathsPerDay: 50,
  citiesPerDay: 20,
  campaignsPerDay: 20,
} as const;

/** Identifiants aléatoires du visiteur et de la visite (mesure avancée, avec consentement). */
export const TRACKING_ID = /^[a-z0-9]{16,32}$/;

/** Mesure avancée : présente seulement si le visiteur a accepté dans le bandeau. */
export interface CollectTracking {
  visitorId: string;
  sessionId: string;
  /** Première visite de ce visiteur sur le site. */
  newVisitor?: boolean;
}

/** Clé des chemins ou communes regroupés (hors pages connues, au-delà des limites). */
export const OTHER_KEY = '*';

/**
 * Pages des sites clients et leur libellé (routes de apps/sites). Seules ces pages sont
 * comptées par chemin : un script qui inventerait des chemins ne fait pas grossir les agrégats.
 */
export const SITE_PAGE_LABELS: Readonly<Record<string, string>> = {
  '/': 'Accueil',
  '/mentions-legales': 'Mentions légales',
  '/confidentialite': 'Confidentialité',
  '/merci': 'Demande envoyée',
};

/** Adresse d'une page d'un site multipage (`<slug>`, étape 19) : source unique du format. */
export const PAGE_SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;
const PAGE_PATH = new RegExp(`^/${PAGE_SLUG_PATTERN.source.slice(1)}`);

/**
 * Chemin gardé dans les statistiques : page fixe du site ou page d'un site multipage, sinon
 * `OTHER_KEY`. Aucune lecture du contenu à la collecte : le nombre de chemins reste borné par
 * `pathsPerDay`.
 */
export function statPath(path: string): string {
  const clean = path.length > 1 ? path.replace(/\/+$/, '') : path;
  return Object.hasOwn(SITE_PAGE_LABELS, clean) || PAGE_PATH.test(clean) ? clean : OTHER_KEY;
}

/**
 * Libellé d'un chemin des statistiques (« Autres pages » pour `OTHER_KEY`). Page d'un site
 * multipage : son adresse mise en forme (`/zone-intervention` : « Zone intervention »).
 */
export function sitePageLabel(path: string): string {
  if (path === OTHER_KEY) return 'Autres pages';
  const known = SITE_PAGE_LABELS[path];
  if (known) return known;
  const words = path.replace(/^\//, '').replace(/-/g, ' ');
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : path;
}

/**
 * Requête interne `POST /api/internal/sites/collect` (serveur de rendu → API). Le site vient
 * du Host ; l'IP ne sert qu'à la limitation de débit (empreinte éphémère, jamais stockée) ;
 * le User-Agent ne sert qu'à déduire le type d'appareil.
 */
export interface InternalCollectRequest {
  host: string;
  clientIp: string;
  type: SiteEventType;
  path: string;
  /** Référent de la première page de la visite (source de la visite). */
  referrer?: string;
  /** Première page vue de la visite (décidé par le navigateur, sans identifiant). */
  entry?: boolean;
  /** ENGAGEMENT : secondes au premier plan depuis le dernier envoi. */
  seconds?: number;
  userAgent?: string;
  /** Commune estimée par le CDN (en-tête de confiance), jamais l'IP. */
  city?: string;
  /**
   * Page d'entrée : paramètres utm_* de l'adresse (provenance de la visite, comme le référent :
   * mesure exemptée, sans identifiant).
   */
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  tracking?: CollectTracking;
}

// ---------------------------------------------------------------------------
// Écran Visibilité (`GET /sites/:siteId/visibility`)
// ---------------------------------------------------------------------------

/** Valeur sur la période et sur la période précédente. */
export interface PeriodValue {
  value: number;
  previous: number;
}

/**
 * État de la connexion Search Console. `UNAVAILABLE` : Google n'est pas configuré sur cette
 * installation (local sans identifiants OAuth).
 */
export const SEARCH_CONSOLE_STATES = [
  'UNAVAILABLE',
  'NOT_CONNECTED',
  'CONNECTED',
  'PROPERTY_NOT_FOUND',
  'ACCESS_REVOKED',
  'SYNC_FAILED',
] as const;
export type SearchConsoleState = (typeof SEARCH_CONSOLE_STATES)[number];

/** Codes stockés dans `Integration.lastError` (le détail technique reste dans les journaux). */
export const INTEGRATION_ERRORS = {
  propertyNotFound: 'PROPERTY_NOT_FOUND',
  accessRevoked: 'ACCESS_REVOKED',
  syncFailed: 'SYNC_FAILED',
} as const;

export interface SearchConsoleStatus {
  state: SearchConsoleState;
  /** Propriété suivie (`sc-domain:plomberie-martin.fr`). */
  property: string | null;
  accountEmail: string | null;
  lastSyncedAt: IsoDateTime | null;
}

export interface GoogleKpis {
  /** Apparitions dans les résultats Google. */
  impressions: PeriodValue;
  clicks: PeriodValue;
  /** Taux de clic en pourcentage. */
  ctr: PeriodValue;
  /** Position moyenne sur les principales recherches (pondérée par les apparitions). */
  position: PeriodValue;
  /** Nombre de recherches prises en compte pour la position (20 au plus). */
  positionQueries: number;
}

export interface VisibilityDailyPoint {
  date: IsoDate;
  visits: number;
  pageViews: number;
  leads: number;
}

export interface DeviceShare {
  device: DeviceType;
  visits: number;
  /** Pourcentage entier (la somme fait 100). */
  share: number;
}

export interface PageViews {
  /** Chemin, ou `OTHER_KEY` pour les autres pages. */
  path: string;
  label: string;
  views: number;
}

export interface CityShare {
  /** Commune, ou `null` pour « Autres communes ». */
  city: string | null;
  visits: number;
  share: number;
}

export interface SearchQueryRow {
  query: string;
  impressions: number;
  clicks: number;
  /** Taux de clic en pourcentage. */
  ctr: number;
  position: number;
  /**
   * Places gagnées (positif) ou perdues depuis la période précédente ; `null` si la recherche
   * est nouvelle, ou si la période précédente n'a aucune donnée (`searchesComparable`).
   */
  positionChange: number | null;
}

/** Campagne (utm_campaign, sinon utm_source) et ses visites. */
export interface CampaignVisits {
  campaign: string;
  visits: number;
}

/**
 * Mesure avancée : seulement les visiteurs ayant accepté dans le bandeau. Les parts sont en
 * pourcentage entier, `null` sans donnée.
 */
export interface AdvancedAudience {
  /** Choix exprimés dans le bandeau : part d'acceptation. */
  consentRate: number | null;
  consentChoices: number;
  /** Visiteurs distincts (ayant accepté) sur la période. */
  visitors: PeriodValue;
  /** Part des visiteurs déjà venus avant la période ou revenus pendant. */
  returningRate: number | null;
  /** Part des visites suivies d'une seule page. */
  bounceRate: number | null;
  /** Entonnoir : visites, formulaires commencés, formulaires envoyés (tous visiteurs). */
  funnel: { visits: number; formStarts: number; formSubmits: number };
  campaigns: CampaignVisits[];
  /** Pages où se terminent les visites suivies (6 au plus). */
  exitPages: PageViews[];
}

export interface VisibilityResponse {
  period: DashboardPeriod;
  from: IsoDate;
  to: IsoDate;
  searchConsole: SearchConsoleStatus;
  /** `null` tant qu'aucune donnée Search Console n'est disponible. */
  google: GoogleKpis | null;
  engagement: {
    /** Temps moyen passé par visite, en secondes. */
    secondsPerVisit: PeriodValue;
    /** Pages vues par visite (au dixième). */
    pagesPerVisit: number;
  };
  visits: PeriodValue;
  daily: VisibilityDailyPoint[];
  devices: DeviceShare[];
  /** Pages les plus vues (6 au plus). */
  pages: PageViews[];
  /** 4 premières communes, puis « Autres communes ». */
  cities: CityShare[];
  /** Recherches Google les plus cliquées (20 au plus). */
  searches: SearchQueryRow[];
  /** La période précédente a des données Search Console : l'évolution a un sens. */
  searchesComparable: boolean;
  advanced: AdvancedAudience;
}

/** Réponse de `POST /sites/:siteId/integrations/search-console` : page de Google à ouvrir. */
export interface SearchConsoleConnectResponse {
  url: string;
}
