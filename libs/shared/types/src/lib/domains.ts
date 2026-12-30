/**
 * Noms de domaine d'un site (étape 12) : sous-domaine gratuit, domaine acheté par Weboria
 * (inclus dans l'abonnement) ou domaine du client relié par ses DNS.
 */
import type { DomainStatus, DomainType } from './enums';
import type { IsoDateTime } from './models';

/** Codes d'erreur métier (400, 403, 409) que le dashboard traite à part. */
export const DOMAIN_ERRORS = {
  /** Nom de domaine mal formé, extension inconnue, ou adresse de Weboria. */
  invalid: 'INVALID_DOMAIN',
  /** Domaine déjà relié à un autre site. */
  taken: 'DOMAIN_TAKEN',
  /** Domaine déjà enregistré par quelqu'un d'autre (achat impossible). */
  unavailable: 'DOMAIN_UNAVAILABLE',
  /** Extension ou prix hors de ce que la formule inclut. */
  notIncluded: 'DOMAIN_NOT_INCLUDED',
  /** Le domaine inclus dans la formule est déjà pris pour ce site. */
  includedUsed: 'INCLUDED_DOMAIN_USED',
  /** Achat possible seulement avec un abonnement payé et à jour. */
  subscriptionRequired: 'SUBSCRIPTION_REQUIRED',
  /** Recherche indisponible (registrar injoignable). */
  searchUnavailable: 'DOMAIN_SEARCH_UNAVAILABLE',
} as const;

/** Nom proposé par la recherche (étape Domaine, écran Nom de domaine). */
export interface DomainSuggestion {
  hostname: string;
  /** `null` : disponibilité inconnue (registrar trop lent), à relancer. */
  available: boolean | null;
  /** Disponible et inclus dans la formule (extension et prix sous le plafond). */
  included: boolean;
  /** Raison affichable quand le nom n'est pas proposable. */
  reason: string | null;
}

export interface DomainSearchResponse {
  query: string;
  suggestions: DomainSuggestion[];
}

export type DnsRecordType = 'A' | 'AAAA' | 'CNAME' | 'TXT';

/** Enregistrement DNS à créer chez le registrar du client. */
export interface DnsRecord {
  type: DnsRecordType;
  /** Nom complet (`_weboria.plomberie-martin.fr`). */
  name: string;
  value: string;
  /** `ownership` : preuve de propriété ; `routing` : fait pointer le domaine vers Weboria. */
  purpose: 'ownership' | 'routing';
}

export interface SiteDomain {
  id: string;
  hostname: string;
  type: DomainType;
  status: DomainStatus;
  isPrimary: boolean;
  /** Acheté et renouvelé par Weboria (sinon : domaine du client, relié). */
  managedByWeboria: boolean;
  expiresAt: IsoDateTime | null;
  lastCheckedAt: IsoDateTime | null;
  /** Dernier problème constaté (DNS, commande), affichable. */
  issue: string | null;
  /** Enregistrements à créer, pour un domaine relié pas encore actif. */
  dns: DnsRecord[] | null;
  createdAt: IsoDateTime;
}

export interface SiteDomainsResponse {
  domains: SiteDomain[];
  /** Le domaine inclus dans la formule n'est pas encore utilisé. */
  includedDomainAvailable: boolean;
  /** Achat possible maintenant (abonnement payé et à jour, ou développement sans Stripe). */
  canPurchase: boolean;
}

export interface ConnectDomainRequest {
  hostname: string;
}

export interface PurchaseDomainRequest {
  hostname: string;
}

/** Demande du code de transfert : le code suffit à emporter le domaine. */
export interface DomainTransferCodeRequest {
  /** Mot de passe du compte (nouvelle authentification) ; absent pour un compte Google seul. */
  password?: string;
}

/** Code de transfert (AuthInfo) d'un domaine acheté : il appartient à l'artisan. */
export interface DomainTransferCodeResponse {
  hostname: string;
  code: string;
}

/**
 * Nom de domaine saisi par l'artisan, normalisé : sans schéma, chemin, port ni `www.`, en
 * minuscules, accents convertis en punycode. `null` s'il n'est pas utilisable comme domaine
 * (IP, un seul libellé, extension non alphabétique). Validation syntaxique seulement : les
 * suffixes publics et les adresses de Weboria sont vérifiés par le serveur.
 */
export function normalizeCustomHostname(input: string | null | undefined): string | null {
  const raw = input?.trim();
  if (!raw || raw.length > 260) return null;
  let hostname: string;
  try {
    hostname = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `http://${raw}`).hostname;
  } catch {
    return null;
  }
  hostname = hostname
    .toLowerCase()
    .replace(/\.$/, '')
    .replace(/^www\./, '');
  const label = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';
  const tld = '(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})';
  return hostname.length <= 253 && new RegExp(`^(?:${label}\\.)+${tld}$`).test(hostname)
    ? hostname
    : null;
}
