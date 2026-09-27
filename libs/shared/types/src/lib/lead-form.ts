/**
 * Formulaire de demande des sites clients et événements « clic » (bouton d'appel) : contrats
 * entre le serveur de rendu (apps/sites), qui reçoit le formulaire sur le domaine du site, et
 * l'API interne, qui crée le prospect. Le site est toujours résolu depuis le Host, jamais
 * depuis un champ envoyé par le navigateur.
 */
import type { TrafficSource } from './enums';
import { LEAD_LIMITS } from './leads';

/** Chemin de page d'un site (`/`, `/mentions-legales`) : pas de domaine, pas d'espace. */
export const SITE_PATH = /^\/[^\s]*$/;

/** Téléphone accepté par le formulaire (API). */
export const LEAD_PHONE = /^\+?[0-9 ().-]{6,20}$/;
/**
 * Même règle pour l'attribut HTML `pattern` (compilé avec le drapeau `v` : parenthèses et
 * tiret échappés dans la classe).
 */
export const LEAD_PHONE_HTML_PATTERN = '\\+?[0-9 .\\(\\)\\-]{6,20}';

/** Limites du formulaire public (plus strictes que la saisie dans le dashboard). */
export const LEAD_FORM_LIMITS = {
  ...LEAD_LIMITS,
  message: 2000,
  /** Pages vues gardées pour la fiche (les dernières). */
  pagesViewed: 10,
  path: 200,
  referrer: 500,
  turnstileToken: 2048,
} as const;

/** Champs saisis par le visiteur. */
export interface LeadFormFields {
  name: string;
  phone: string;
  email?: string;
  city?: string;
  subject: string;
  message: string;
  isUrgent: boolean;
}

/** Contexte de la visite, collecté sans cookie ni identifiant (stockage de l'onglet). */
export interface LeadFormVisit {
  /** Première page vue de la visite (`/depannage-fuite`). */
  landingPath?: string;
  /** Référent de la première page (`https://www.google.com/`), pour la source. */
  referrer?: string;
  pagesViewed?: string[];
}

/** Requête interne `POST /api/internal/sites/leads` (serveur de rendu → API). */
export interface InternalLeadRequest extends LeadFormFields, LeadFormVisit {
  /** Host de la requête du visiteur : seule source du site. */
  host: string;
  /** IP du visiteur : limitation de débit et Turnstile, jamais conservée (empreinte seule). */
  clientIp: string;
  turnstileToken?: string;
}

export const SITE_EVENT_TYPES = ['CALL_CLICK', 'EMAIL_CLICK'] as const;
export type SiteEventType = (typeof SITE_EVENT_TYPES)[number];

/** Requête interne `POST /api/internal/sites/events` (clic sur « Appeler »…). */
export interface InternalSiteEventRequest {
  host: string;
  clientIp: string;
  type: SiteEventType;
  path: string;
  referrer?: string;
  userAgent?: string;
}

/**
 * Source d'une visite d'après le référent de sa première page. Google Maps (fiche
 * d'établissement) est distingué de la recherche ; un référent du site lui-même compte comme
 * accès direct.
 */
export function classifyTrafficSource(
  referrer: string | null | undefined,
  siteHost?: string,
): TrafficSource {
  if (!referrer) return 'DIRECT';
  let url: URL;
  try {
    url = new URL(referrer);
  } catch {
    return 'DIRECT';
  }
  const host = url.hostname.replace(/^www\./, '').toLowerCase();
  if (siteHost && host === siteHost.replace(/^www\./, '').toLowerCase()) return 'DIRECT';
  // Application Google (Android) : recherche.
  if (url.protocol === 'android-app:') {
    return url.hostname.startsWith('com.google.android') ? 'GOOGLE_SEARCH' : 'OTHER';
  }
  const google = /^(?:maps\.)?google\.(?:[a-z]{2,3}|co\.[a-z]{2}|com\.[a-z]{2})$/.test(host);
  if (
    (google && (host.startsWith('maps.') || url.pathname.startsWith('/maps'))) ||
    host === 'maps.app.goo.gl'
  ) {
    return 'GOOGLE_MAPS';
  }
  if (google) return 'GOOGLE_SEARCH';
  if (/(^|\.)(facebook|instagram)\.com$|^(l\.|lm\.)?facebook\.com$|^fb\.me$/.test(host))
    return 'SOCIAL';
  return 'OTHER';
}
