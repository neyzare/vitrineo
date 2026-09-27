import type { DefaultJobOptions } from 'bullmq';

/**
 * Contrats des files BullMQ entre l'API (qui enfile) et le worker (qui traite).
 * Nom de file = domaine (skill nestjs-conventions).
 */
export const QUEUES = {
  notifications: 'notifications',
  sites: 'sites',
} as const;

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

/** Jobs de la file `notifications`. */
export const NOTIFICATION_JOBS = {
  passwordReset: 'password-reset',
} as const;

/**
 * Demande de réinitialisation. L'API n'enfile que l'e-mail (normalisé), qu'un compte existe
 * ou non : le worker cherche l'utilisateur, crée le jeton et envoie l'e-mail. Le jeton en
 * clair n'existe ainsi que dans la mémoire du worker et dans l'e-mail, jamais dans Redis.
 */
export interface PasswordResetJob {
  email: string;
}

/** Jobs de la file `sites`. */
export const SITE_JOBS = {
  purgeCache: 'purge-cache',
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
export function passwordResetDeduplication(emailHash: string): { id: string; ttl: number } {
  return { id: `reset-${emailHash}`, ttl: 5 * 60_000 };
}
