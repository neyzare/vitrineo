/**
 * Contrats de l'espace d'administration (`/admin/*`), réservé aux comptes de `ADMIN_EMAILS`.
 * Les montants sont en centimes, HT.
 */
import type { BillingInterval, InvoiceStatus, SubscriptionStatus } from './enums';
import type { IsoDate, IsoDateTime } from './models';
import { PLAN_PRICE_CENTS, type PlanId } from './plans';

export interface AdminOverviewResponse {
  /**
   * Revenu mensuel récurrent au prix catalogue (annuel ramené au mois), abonnements qui
   * donnent accès. Les remises en cours (codes promo) n'en sont pas déduites.
   */
  mrrCents: number;
  /** Abonnements qui donnent accès (actifs, à l'essai, en relance de paiement). */
  subscribers: number;
  byPlan: Record<PlanId, number>;
  byInterval: Record<BillingInterval, number>;
  /** Paiement refusé, relances de Stripe en cours. */
  pastDue: number;
  /** Résiliation programmée en fin de période. */
  canceling: number;
  newLast30Days: number;
  canceledLast30Days: number;
  /** Inscriptions commencées et pas terminées (sites en création). */
  onboarding: number;
  /** Factures payées des 12 derniers mois, du plus ancien au mois en cours (`AAAA-MM`). */
  revenueByMonth: { month: string; amountExclTaxCents: number }[];
}

export interface AdminSubscriber {
  siteId: string;
  siteName: string;
  slug: string;
  /** Propriétaire du site ; `null` si le compte n'existe plus. */
  ownerName: string | null;
  ownerEmail: string | null;
  plan: PlanId;
  interval: BillingInterval;
  status: SubscriptionStatus;
  subscribedAt: IsoDateTime;
  currentPeriodEnd: IsoDateTime | null;
  cancelAtPeriodEnd: boolean;
}

/** Facture d'un client (abonnement, ou facture ponctuelle créée depuis l'administration). */
export interface AdminInvoice {
  /** Identifiant de la facture chez Stripe. */
  id: string;
  siteId: string;
  siteName: string;
  number: string | null;
  status: InvoiceStatus;
  issuedAt: IsoDateTime;
  paidAt: IsoDateTime | null;
  amountExclTaxCents: number;
  taxCents: number;
  amountInclTaxCents: number;
  /** PDF hébergé par Stripe. */
  pdfUrl: string | null;
}

/** Facture ponctuelle (prestation hors abonnement), TVA de 20 % ajoutée au montant HT. */
export interface CreateInvoiceRequest {
  /** Libellé de la ligne, lu par le client. */
  description: string;
  amountExclTaxCents: number;
  /** Envoyer la facture au client par e-mail (lien de paiement Stripe). */
  send: boolean;
}

export const INVOICE_DESCRIPTION_MAX = 200;

/** Offre d'un code promo : `months` mois à `priceCents` par mois sur une formule. */
export interface PromoOffer {
  plan: PlanId;
  interval: BillingInterval;
  /** Prix HT par mois pendant l'offre (100 = 1 €). */
  priceCents: number;
  /** Nombre de mois au prix de l'offre (1 à 12). */
  months: number;
}

export interface CreatePromoCodeRequest extends PromoOffer {
  /** Code saisi par le client sur la page de paiement (lettres, chiffres, tirets). */
  code: string;
  /** Nombre d'utilisations au total ; sans limite si absent. */
  maxRedemptions?: number;
  /** Dernier jour de validité ; sans date de fin si absent. */
  expiresOn?: IsoDate;
  /** Réservé aux clients qui n'ont encore rien payé. */
  newCustomersOnly: boolean;
}

export interface AdminPromoCode {
  id: string;
  code: string;
  active: boolean;
  /** `null` pour un code créé directement dans Stripe (hors de cet écran). */
  offer: PromoOffer | null;
  timesRedeemed: number;
  maxRedemptions: number | null;
  expiresAt: IsoDateTime | null;
  newCustomersOnly: boolean;
  createdAt: IsoDateTime;
}

export interface UpdatePromoCodeRequest {
  active: boolean;
}

export const PROMO_CODE_PATTERN = /^[A-Z0-9-]{3,30}$/;
export const PROMO_MAX_MONTHS = 12;

/**
 * Remise Stripe d'une offre, en centimes HT.
 * - Mensuel : (prix - prix promo) retiré de chaque facture pendant `months` mois.
 * - Annuel : une seule facture par an, donc la remise des `months` premiers mois (au prix
 *   mensuel de l'annuel, soit 1/12 de l'année) est retirée en une fois de la première facture.
 * `null` si l'offre n'est pas une remise (prix promo supérieur ou égal au prix normal).
 */
export function promoDiscount(
  offer: PromoOffer,
): { amountOffCents: number; repeatMonths: number | null } | null {
  const price = PLAN_PRICE_CENTS[offer.plan][offer.interval];
  const amountOffCents =
    offer.interval === 'MONTH'
      ? price - offer.priceCents
      : Math.round((price * offer.months) / 12) - offer.priceCents * offer.months;
  if (amountOffCents <= 0) return null;
  return { amountOffCents, repeatMonths: offer.interval === 'MONTH' ? offer.months : null };
}

/** Second facteur : code à 6 chiffres de l'application d'authentification. */
export interface UnlockAdminRequest {
  code: string;
}

/** Codes d'erreur de l'administration (champ `code` des réponses 4xx). */
export const ADMIN_ERRORS = {
  /** Second facteur pas encore saisi pour cette session. */
  otpRequired: 'ADMIN_OTP_REQUIRED',
  otpInvalid: 'ADMIN_OTP_INVALID',
} as const;
