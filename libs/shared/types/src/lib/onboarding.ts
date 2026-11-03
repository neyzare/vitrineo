/**
 * Contrats de l'inscription en 6 étapes (`/onboarding/*` et `/sites/:siteId/onboarding/*`).
 * Les réponses sont typées par `TAnswers` (`OnboardingAnswers` de `@weboria/site-schema` côté
 * dashboard) et le contenu par `TContent` (`SiteContent`) ; validés par Zod côté API.
 */
import type { AiGenerationStatus, SiteStatus, SiteStyle } from './enums';
import type { IsoDateTime } from './models';

/** Codes d'erreur métier (409) que le dashboard traite à part. */
export const ONBOARDING_ERRORS = {
  /** Le site est déjà en ligne : l'onboarding est terminé. */
  alreadyLaunched: 'ALREADY_LAUNCHED',
  /** Le sous-domaine vient d'être pris par un autre site. */
  slugTaken: 'SLUG_TAKEN',
  /** Plus de génération IA possible pour ce site (ou coupe-circuit du jour). */
  generationLimit: 'GENERATION_LIMIT',
  /** Mise en ligne sans paiement désactivée (Stripe, étape 11). */
  paymentRequired: 'PAYMENT_REQUIRED',
} as const;

/** Démarrage de l'onboarding (étape Métier) : crée le site, ou reprend celui en cours. */
export interface StartOnboardingRequest {
  trade: string;
  customTrade?: string;
}

export interface OnboardingResponse<TAnswers = unknown> {
  siteId: string;
  status: SiteStatus;
  /** Dernière étape atteinte (1 à 6) : reprise de l'assistant. */
  step: number;
  answers: TAnswers;
  /** Sous-domaine proposé à l'étape Domaine (depuis le nom de l'entreprise). */
  suggestedSlug: string | null;
  /** Domaine des sous-domaines gratuits (`weboria.fr`, `localhost` en local). */
  baseDomain: string;
  /** Mise en ligne sans paiement (développement, sans Stripe). */
  freeLaunch: boolean;
  /** Paiement par Stripe Checkout avant la mise en ligne. */
  billingEnabled: boolean;
  /** Envoi du logo possible (stockage configuré). */
  uploadsEnabled: boolean;
}

export interface SlugAvailabilityResponse {
  slug: string;
  available: boolean;
  /** Raison du refus, affichable. */
  reason: string | null;
}

/** Informations légales pré-remplies depuis l'annuaire des entreprises (modifiables). */
export interface SiretLookupResponse {
  /** `false` : entreprise introuvable, non diffusible ou annuaire indisponible (saisie manuelle). */
  found: boolean;
  legal: {
    legalName: string;
    legalForm: string;
    director: string;
    street: string;
    postalCode: string;
    city: string;
  } | null;
}

export interface AiGenerationSummary {
  id: string;
  status: AiGenerationStatus;
  createdAt: IsoDateTime;
  /** Les réponses ont changé depuis la génération : les textes peuvent être régénérés. */
  stale: boolean;
}

export interface AiGenerationResponse<TContent = unknown> {
  generation: AiGenerationSummary | null;
  /**
   * Aperçu du site (réponses et textes rédigés, ou textes par défaut si la génération a
   * échoué) ; `null` tant que l'étape Activité n'est pas complète.
   */
  content: TContent | null;
  /** Textes par défaut (sans IA) dans l'aperçu. */
  usedFallback: boolean;
  /**
   * Style conseillé pour l'activité (composition de l'IA, sinon celui du métier), proposé à
   * l'étape Style tant que le client n'a pas choisi ; `null` avant l'étape Activité.
   */
  recommendedStyle: SiteStyle | null;
  /** Générations encore possibles pour ce site. */
  remaining: number;
}

export const LAUNCH_CHECK_KEYS = ['published', 'domain', 'ssl', 'legal', 'sitemap'] as const;
export type LaunchCheckKey = (typeof LAUNCH_CHECK_KEYS)[number];

export interface LaunchCheck {
  key: LaunchCheckKey;
  done: boolean;
  /** Précision affichée (« En local, sans HTTPS »). */
  detail: string | null;
}

/** Écran Succès : état réel, vérifié par une requête sur le site public. */
export interface LaunchChecklistResponse {
  url: string;
  host: string;
  checks: LaunchCheck[];
}
