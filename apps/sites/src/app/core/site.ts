import { InjectionToken } from '@angular/core';
import type { SiteContent } from '@weboria/site-schema';
import type {
  InternalAppointmentByToken,
  InternalAvailabilityResponse,
  SiteRenderResponse,
} from '@weboria/shared-types';

/** Site publié en cours de rendu (réponse de l'API interne). */
export type RenderedSite = SiteRenderResponse<SiteContent>;

/**
 * Site de la requête. Fourni à chaque rendu depuis REQUEST_CONTEXT (voir app.config.server.ts) :
 * jamais d'état global partagé entre deux requêtes, donc entre deux sites.
 */
export const SITE = new InjectionToken<RenderedSite>('SITE');

/** Hébergeur des sites (mentions légales), issu de la configuration du serveur. */
export interface HostingProvider {
  name: string;
  address: string;
  phone: string;
}

export const HOSTING = new InjectionToken<HostingProvider>('HOSTING');

/** Réglages du formulaire de demande, issus de la configuration du serveur. */
export interface FormConfig {
  /** Clé publique Cloudflare Turnstile ; absente en local (vérification désactivée). */
  turnstileSiteKey?: string;
  /** Envoi refusé : la page est rendue à nouveau avec la saisie et le message d'erreur. */
  submission?: FormSubmission;
}

/** Saisie renvoyée au visiteur après un envoi refusé (jamais mise en cache). */
export interface FormSubmission {
  error: string;
  values: {
    name?: string;
    phone?: string;
    email?: string;
    city?: string;
    subject?: string;
    message?: string;
    isUrgent?: boolean;
  };
}

export const FORM_CONFIG = new InjectionToken<FormConfig>('FORM_CONFIG');

/** Saisie d'une réservation refusée, renvoyée dans le formulaire. */
export interface BookingValues {
  name?: string;
  phone?: string;
  email?: string;
  message?: string;
}

/**
 * Réservation en ligne (Premium) : données lues par server.ts pour cette requête (créneaux,
 * envoi refusé, lien d'annulation). Jamais mises en cache.
 */
export interface BookingState {
  /** Prestations et créneaux libres ; `null` si l'API ne répond pas. */
  availability?: InternalAvailabilityResponse | null;
  /** Réservation refusée : message, saisie du visiteur. */
  submission?: { error: string; values: BookingValues };
  /** Page d'annulation : le rendez-vous du lien (`null` : lien inconnu), et s'il vient d'être annulé. */
  cancellation?: { appointment: InternalAppointmentByToken | null; done: boolean };
}

export const BOOKING = new InjectionToken<BookingState>('BOOKING');
