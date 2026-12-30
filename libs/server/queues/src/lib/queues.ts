import type { DefaultJobOptions } from 'bullmq';

/**
 * Contrats des files BullMQ entre l'API (qui enfile) et le worker (qui traite).
 * Nom de file = domaine (skill nestjs-conventions).
 */
export const QUEUES = {
  notifications: 'notifications',
  sites: 'sites',
  analytics: 'analytics',
  googleSync: 'google-sync',
  media: 'media',
  ai: 'ai',
  billing: 'billing',
  domains: 'domains',
  reports: 'reports',
  privacy: 'privacy',
} as const;

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

/** Jobs de la file `notifications`. */
export const NOTIFICATION_JOBS = {
  passwordReset: 'password-reset',
  /** Vérification de l'adresse e-mail d'un compte (lien de confirmation). */
  emailVerification: 'email-verification',
  /** Inscription avec une adresse qui a déjà un compte : son titulaire est prévenu. */
  accountExists: 'account-exists',
  leadReceived: 'lead-received',
  leadFollowUp: 'lead-follow-up',
  /** Toutes les 5 minutes : demandes restées sans notification (file indisponible), reprises. */
  recoverLeadNotifications: 'recover-lead-notifications',
  /** Paiement refusé : e-mail au propriétaire avec le lien de mise à jour de la carte. */
  paymentFailed: 'payment-failed',
  /** Site mis en pause (impayé ou fin d'abonnement). */
  sitePaused: 'site-paused',
  /** Rapport mensuel (maquette EmailRapport), une fois par rapport. */
  monthlyReport: 'monthly-report',
  /** Invitation d'un collaborateur : le worker crée le jeton et envoie l'e-mail. */
  siteInvitation: 'site-invitation',
  /** Le lundi à 8 h (Paris) : un job `weekly-digest` par site qui a gardé le récap. */
  scheduleWeeklyDigest: 'schedule-weekly-digest',
  /** Récap hebdomadaire d'un site : demandes, appels et visites des 7 derniers jours. */
  weeklyDigest: 'weekly-digest',
  /** Rendez-vous réservé : confirmation au client, avec le lien d'annulation. */
  appointmentBooked: 'appointment-booked',
  /** Rappel au client la veille du rendez-vous (job différé ; rien si annulé entre-temps). */
  appointmentReminder: 'appointment-reminder',
  /** Rendez-vous annulé : e-mail à l'autre partie (client ou professionnel). */
  appointmentCancelled: 'appointment-cancelled',
} as const;

/**
 * Rendez-vous en ligne (Premium) : le worker relit le rendez-vous et son prospect en base. Le
 * jeton du lien d'annulation est tiré par le worker à la confirmation : il n'existe que dans
 * l'e-mail (son SHA-256 est enregistré sur le rendez-vous).
 */
export interface AppointmentJob {
  siteId: string;
  appointmentId: string;
}

export const appointmentJobId = {
  booked: (id: string) => `appointment-booked-${id}`,
  reminder: (id: string) => `appointment-reminder-${id}`,
  cancelled: (id: string) => `appointment-cancelled-${id}`,
};

/**
 * Invitation à envoyer. Comme pour la réinitialisation, le jeton en clair n'existe que dans
 * la mémoire du worker et dans l'e-mail : le worker le tire, enregistre son SHA-256 sur
 * l'invitation (ce qui invalide un lien précédent), puis envoie l'e-mail.
 */
export interface SiteInvitationJob {
  siteId: string;
  invitationId: string;
}

export interface WeeklyDigestJob {
  siteId: string;
  /** Jour de planification (`2026-10-05`) : la semaine couverte et la clé d'envoi en dépendent. */
  week: string;
}

export const weeklyDigestJobId = (siteId: string, week: string) => `digest-${siteId}-${week}`;

/** E-mail du rapport mensuel : relu en base (le rapport porte `sentAt`). */
export interface MonthlyReportMailJob {
  siteId: string;
  reportId: string;
}

export const monthlyReportMailJobId = (reportId: string) => `monthly-report-${reportId}`;

/**
 * E-mail de facturation d'un site. `reference` rend l'envoi unique (facture, abonnement) :
 * un événement Stripe rejoué n'envoie pas deux fois le même e-mail.
 */
export interface BillingNotificationJob {
  siteId: string;
  reference: string;
}

export const billingNotificationJobId = {
  paymentFailed: (invoiceId: string) => `payment-failed-${invoiceId}`,
  sitePaused: (reference: string) => `site-paused-${reference}`,
};

/**
 * Nouvelle demande reçue par un site : e-mail à l'artisan, SMS si urgente, puis relance
 * programmée. Le worker relit tout en base (réglages de notification compris).
 */
export interface LeadReceivedJob {
  siteId: string;
  leadId: string;
}

/** Relance : n'envoie rien si la demande a été traitée entre-temps. */
export type LeadFollowUpJob = LeadReceivedJob;

/**
 * Identifiants de job déterministes : une même demande n'est mise en file qu'une fois, même
 * si l'API ou le worker rejoue l'ajout (BullMQ ignore un jobId déjà présent).
 */
export const leadJobId = {
  received: (leadId: string) => `lead-received-${leadId}`,
  followUp: (leadId: string) => `lead-follow-up-${leadId}`,
};

/**
 * Marqueurs « déjà envoyé » (Redis) : un job rejoué après une erreur ne renvoie pas l'e-mail
 * ou le SMS déjà partis. Posés après l'envoi, gardés 7 jours.
 */
export const NOTIFICATION_SENT_KEYS = {
  leadEmail: (leadId: string) => `notif:lead-email:${leadId}`,
  leadSms: (leadId: string) => `notif:lead-sms:${leadId}`,
  leadFollowUp: (leadId: string) => `notif:lead-follow-up:${leadId}`,
  weeklyDigest: (reference: string) => `notif:weekly-digest:${reference}`,
  ttlSeconds: 7 * 24 * 60 * 60,
} as const;

/**
 * Demande de réinitialisation. L'API n'enfile que l'e-mail (normalisé), qu'un compte existe
 * ou non : le worker cherche l'utilisateur, crée le jeton et envoie l'e-mail. Le jeton en
 * clair n'existe ainsi que dans la mémoire du worker et dans l'e-mail, jamais dans Redis.
 */
export interface PasswordResetJob {
  email: string;
}

export type NotificationJob =
  | PasswordResetJob
  | EmailVerificationJob
  | LeadReceivedJob
  | BillingNotificationJob
  | MonthlyReportMailJob
  | SiteInvitationJob
  | WeeklyDigestJob
  | AppointmentJob;

/** Jobs de la file `sites`. */
export const SITE_JOBS = {
  purgeCache: 'purge-cache',
  /**
   * Chaque minute : reprend les purges demandées mais jamais confirmées
   * (`Site.cachePurgePendingSince`), par exemple quand Redis était indisponible à la publication.
   */
  sweepPurges: 'sweep-purges',
} as const;

/**
 * Purge du cache d'un site après un changement visible (publication, couleur, statut,
 * domaines). Le worker supprime d'abord les clés Redis, puis purge le CDN, dans cet ordre :
 * purger le CDN avant Redis le ferait recharger l'ancienne version et la garder 24 h.
 * Les hôtes retirés du site sont dans l'ensemble `SITE_CACHE_KEYS.purgeHosts(siteId)`.
 */
export interface PurgeSiteCacheJob {
  siteId: string;
}

/** Purges en attente depuis plus longtemps que ce délai : reprises par le balayage. */
export const PURGE_SWEEP_GRACE_MS = 30_000;

/**
 * Regroupe les purges rapprochées d'un même site (plusieurs enregistrements en quelques
 * secondes) : le job attend 2 s et chaque nouvelle demande remplace celle en attente.
 */
export function purgeSiteCacheOptions(siteId: string): {
  delay: number;
  deduplication: { id: string; ttl: number; extend: boolean; replace: boolean };
} {
  return {
    delay: 2_000,
    deduplication: { id: `purge-site-${siteId}`, ttl: 2_000, extend: true, replace: true },
  };
}

/**
 * Clés Redis du cache de rendu, partagées par l'API (lecture, écriture) et le worker (purge).
 * Deux niveaux : l'hôte pointe vers le site, le site vers son contenu publié. La clé d'un
 * hôte ne dépend que du nom d'hôte normalisé : deux sites ne partagent jamais une entrée.
 */
export const SITE_CACHE_KEYS = {
  host: (hostname: string) => `site:host:${hostname}`,
  content: (siteId: string) => `site:content:${siteId}`,
  /** Hôtes retirés d'un site, à purger en plus de ses domaines actuels (vidé par le worker). */
  purgeHosts: (siteId: string) => `site:purge-hosts:${siteId}`,
  /** Valeur d'un hôte inconnu (cache négatif). */
  unknownHost: 'none',
} as const;

/**
 * Jobs de la file `analytics`, tous planifiés par le worker (job schedulers BullMQ, stockés
 * dans Redis : une seule planification quel que soit le nombre de workers) et traités un à
 * un (concurrence 1).
 */
export const ANALYTICS_JOBS = {
  /** Vide la file d'attente Redis des événements vers AnalyticsEvent (toutes les 5 s). */
  drain: 'drain-events',
  /** Recalcule DailyStat du jour (et de la veille juste après minuit), chaque heure. */
  aggregate: 'aggregate',
  /** Nuit : recalcul de J-1 et J-2, partitions à venir, purge des partitions expirées. */
  consolidate: 'consolidate',
} as const;

/**
 * Événement prêt à écrire, poussé par l'API dans la liste Redis `ANALYTICS_KEYS.events`
 * (une opération O(1) par événement, aucun état dans l'API). `id` et `createdAt` sont fixés
 * par l'API : réécrire deux fois le même lot ne crée pas de doublon.
 */
export interface QueuedAnalyticsEvent {
  id: string;
  siteId: string;
  type:
    | 'PAGE_VIEW'
    | 'CALL_CLICK'
    | 'EMAIL_CLICK'
    | 'FORM_SUBMIT'
    | 'ENGAGEMENT'
    | 'FORM_START'
    | 'CONSENT_ACCEPT'
    | 'CONSENT_REFUSE';
  path: string;
  trafficSource: 'GOOGLE_SEARCH' | 'GOOGLE_MAPS' | 'DIRECT' | 'SOCIAL' | 'OTHER';
  device: 'MOBILE' | 'DESKTOP' | 'TABLET';
  isEntry: boolean;
  city: string | null;
  engagedSeconds: number | null;
  /** Mesure avancée (consentement du visiteur) et campagne ; absents des anciens événements. */
  visitorId?: string | null;
  sessionId?: string | null;
  isNewVisitor?: boolean | null;
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  /** ISO 8601. */
  createdAt: string;
}

export const ANALYTICS_KEYS = {
  /** Liste Redis des événements en attente d'écriture (JSON, ajoutés à droite). */
  events: 'analytics:events',
  /** Verrou du vidage : un seul worker lit la tête de liste à la fois. */
  drainLock: 'analytics:drain-lock',
  /** Au-delà, les nouveaux événements sont ignorés (worker arrêté) plutôt que saturer Redis. */
  maxBacklog: 1_000_000,
} as const;

/** Jobs de la file `media`. */
export const MEDIA_JOBS = {
  /** Redimensionne une photo envoyée, retire ses métadonnées et la publie. */
  process: 'process-image',
} as const;

/** Le worker relit la photo en base (par `mediaId` ET `siteId`) : rien d'autre n'est transmis. */
export interface ProcessMediaJob {
  siteId: string;
  mediaId: string;
}

/** Une photo n'est traitée qu'une fois, même si le navigateur confirme l'envoi deux fois. */
export const mediaJobId = (mediaId: string) => `media-${mediaId}`;

/** Jobs de la file `google-sync`. */
export const GOOGLE_SYNC_JOBS = {
  /** Chaque matin : un job `searchConsole` par intégration connectée. */
  daily: 'daily',
  searchConsole: 'search-console',
} as const;

/** Synchro Search Console d'un site. `initial` : première synchro (historique de 90 jours). */
export interface SearchConsoleSyncJob {
  siteId: string;
  initial?: boolean;
}

/**
 * Au plus une synchro Search Console par site et par jour (quota Google), même si le job
 * précédent est déjà terminé et supprimé : la clé de dédoublonnement survit au job.
 * La première synchro (connexion) a sa propre clé.
 */
export function searchConsoleSyncOptions(
  siteId: string,
  day: string,
  initial = false,
): { deduplication: { id: string; ttl: number } } {
  return {
    deduplication: {
      id: `gsc-${siteId}-${initial ? 'initial' : day}`,
      ttl: initial ? 60_000 : 24 * 60 * 60_000,
    },
  };
}

/** Jobs de la file `billing`. */
export const BILLING_JOBS = {
  /** Traitement d'un événement Stripe reçu par le webhook (`StripeEvent`). */
  processEvent: 'process-stripe-event',
  /**
   * Toutes les 5 minutes : reprend les événements jamais traités (Redis indisponible à la
   * réception), puis filet de sécurité des impayés trop anciens.
   */
  sweep: 'sweep-billing',
} as const;

export interface ProcessStripeEventJob {
  eventId: string;
}

/** Un événement Stripe n'est mis en file qu'une fois, même rejoué par Stripe ou le balayage. */
export function stripeEventJobId(eventId: string): string {
  return `stripe-${eventId}`;
}

/** Jobs de la file `domains` (étape 12). */
export const DOMAIN_JOBS = {
  /**
   * Commande d'un domaine inclus, en étapes enregistrées (panier, paiement, livraison, DNS) :
   * une relance reprend où elle s'est arrêtée. Rien n'est commandé avant le premier paiement
   * de l'abonnement.
   */
  register: 'register-domain',
  /** Vérification des DNS d'un domaine (preuve de propriété et routage vers Weboria). */
  check: 'check-domain',
  /**
   * Toutes les 15 minutes : vérifications en attente (intervalle croissant avec l'âge de la
   * demande), commandes à reprendre, domaines actifs qui ne pointent plus vers Weboria,
   * demandes abandonnées, renouvellement selon l'abonnement.
   */
  sweep: 'sweep-domains',
} as const;

/** Le domaine est relu en base avec les deux identifiants (jamais l'un sans l'autre). */
export interface DomainJob {
  siteId: string;
  domainId: string;
}

export const domainJobId = {
  /** Une seule commande en file par domaine. */
  register: (domainId: string) => `register-${domainId}`,
  /** Une vérification par domaine et par minute au plus (bouton « Vérifier maintenant »). */
  check: (domainId: string, at = Date.now()) => `check-${domainId}-${Math.floor(at / 60_000)}`,
};

/** Jobs de la file `reports` (étape 13). */
export const REPORT_JOBS = {
  /** Le 1er du mois (heure de Paris) : un job `generate-report` par site éligible. */
  scheduleMonthly: 'schedule-monthly-reports',
  /** Rapport d'un site pour un mois : agrégats anonymes, rédaction par l'IA, conseils. */
  generate: 'generate-report',
  /** Le lundi : un job `detect-advice` par site éligible. */
  scheduleDetection: 'schedule-advice-detection',
  /** Détection ponctuelle : recherche fréquente sans section, avis sans réponse, rappels. */
  detect: 'detect-advice',
  /** Brouillon de réponse à un avis Google, rédigé par l'IA. */
  draftReviewReply: 'draft-review-reply',
} as const;

export interface GenerateReportJob {
  siteId: string;
  /** Premier jour du mois couvert (`2026-09-01`). */
  month: string;
  /** Lancement à la main : remplace le rapport du mois s'il existe (sans renvoyer l'e-mail). */
  force?: boolean;
}

export interface DetectAdviceJob {
  siteId: string;
}

export interface DraftReviewReplyJob {
  siteId: string;
  reviewId: string;
}

export const reportJobId = {
  generate: (siteId: string, month: string) => `report-${siteId}-${month}`,
  detect: (siteId: string, week: string) => `detect-${siteId}-${week}`,
  /** Une proposition par avis et par minute (une autre peut être demandée ensuite). */
  draftReviewReply: (reviewId: string, at = Date.now()) =>
    `review-draft-${reviewId}-${Math.floor(at / 60_000)}`,
};

/** Jobs de la file `privacy` (étape 14, RGPD). */
export const PRIVACY_JOBS = {
  /** Export complet des données d'un site (`DataExport`), archive ZIP dans le stockage privé. */
  exportData: 'export-data',
  /**
   * Suppression d'un site fermé à la demande de son propriétaire : résiliation Stripe,
   * fichiers du stockage, puis ligne du site (cascade). Chaque étape est rejouable.
   */
  deleteSite: 'delete-site',
  /**
   * Chaque nuit (3 h 30, Paris) : prospects au-delà de la durée de conservation, archives
   * d'export et invitations expirées, suppressions de sites restées en plan.
   */
  maintenance: 'privacy-maintenance',
} as const;

export interface ExportDataJob {
  siteId: string;
  exportId: string;
}

export interface DeleteSiteJob {
  siteId: string;
}

export const privacyJobId = {
  exportData: (exportId: string) => `export-${exportId}`,
  deleteSite: (siteId: string) => `delete-site-${siteId}`,
};

/** Durée de vie d'une archive d'export avant effacement. */
export const DATA_EXPORT_TTL_DAYS = 7;

/**
 * Export en attente depuis plus longtemps : considéré perdu (marqué en échec par la tâche de
 * nuit), un nouvel export peut être demandé.
 */
export const DATA_EXPORT_STALE_MS = 60 * 60_000;

/** Jobs de la file `ai`. */
export const AI_JOBS = {
  /** Rédaction des textes d'un site à l'onboarding (`AiGeneration`). */
  generateCopy: 'generate-copy',
  /** Rédaction des pages par ville d'un site Premium (`CityPagesGeneration`). */
  generateCityPages: 'generate-city-pages',
} as const;

/** Rédaction des pages par ville : le worker relit la génération, écrit les pages et le coût. */
export interface GenerateCityPagesJob {
  siteId: string;
  generationId: string;
}

/** Mêmes règles que la rédaction de l'onboarding : 2 tentatives, jobId = génération. */
export function generateCityPagesOptions(generationId: string): {
  jobId: string;
  attempts: number;
  backoff: { type: 'exponential'; delay: number };
} {
  return {
    jobId: `ai-city-pages-${generationId}`,
    attempts: 2,
    backoff: { type: 'exponential', delay: 10_000 },
  };
}

/**
 * Le worker relit la génération et les réponses en base, appelle Claude, puis écrit la copie
 * et le coût dans `AiGeneration`. L'API seule construit le contenu du site à partir d'elle.
 */
export interface GenerateCopyJob {
  siteId: string;
  generationId: string;
}

/**
 * Chaque appel à Claude est payant : 2 tentatives de job au plus (panne réseau, surcharge de
 * l'API), et jobId = génération (un rejeu de l'ajout n'appelle pas deux fois). Les nouvelles
 * tentatives sur JSON invalide sont gérées dans le job, pas par BullMQ.
 */
export function generateCopyOptions(generationId: string): {
  jobId: string;
  attempts: number;
  backoff: { type: 'exponential'; delay: number };
} {
  return {
    jobId: `ai-copy-${generationId}`,
    attempts: 2,
    backoff: { type: 'exponential', delay: 10_000 },
  };
}

/**
 * Options par défaut : jobs idempotents, 5 tentatives avec attente exponentielle, rien ne
 * reste dans Redis après succès, les échecs sont gardés 24 h pour diagnostic.
 */
export const DEFAULT_JOB_OPTIONS: DefaultJobOptions = {
  attempts: 5,
  backoff: { type: 'exponential', delay: 5_000 },
  removeOnComplete: true,
  removeOnFail: { age: 24 * 60 * 60 },
};

/**
 * Dédoublonnement des demandes de réinitialisation : au plus une par e-mail et par tranche de
 * 5 minutes, même quand le job précédent a déjà été traité (la clé de dédoublonnement de
 * BullMQ survit au job). `emailHash` est le SHA-256 de l'e-mail normalisé.
 */
/** Vérification de l'adresse : le worker tire le jeton (seul son hash est stocké) et l'envoie. */
export interface EmailVerificationJob {
  userId: string;
}

/** Au plus un e-mail de vérification par compte et par tranche de 2 minutes (renvois). */
export function emailVerificationDeduplication(userId: string): { id: string; ttl: number } {
  return { id: `verify-${userId}`, ttl: 2 * 60_000 };
}

/** Au plus un avis « vous avez déjà un compte » par compte et par heure. */
export function accountExistsDeduplication(userId: string): { id: string; ttl: number } {
  return { id: `account-exists-${userId}`, ttl: 60 * 60_000 };
}

export function passwordResetDeduplication(emailHash: string): { id: string; ttl: number } {
  return { id: `reset-${emailHash}`, ttl: 5 * 60_000 };
}
