/**
 * Contrats de l'abonnement (`/sites/:siteId/billing/*`, écran AppAbonnement) et du paiement à
 * l'inscription. Les montants sont en centimes, HT sauf mention contraire.
 */
import type {
  BillingInterval,
  DomainStatus,
  DomainType,
  InvoiceStatus,
  SubscriptionStatus,
} from './enums';
import type { IsoDate, IsoDateTime } from './models';
import type { PlanId } from './plans';

/** Codes d'erreur métier (409) que le dashboard traite à part. */
export const BILLING_ERRORS = {
  /** Paiement en ligne non configuré (pas de clé Stripe). */
  disabled: 'BILLING_DISABLED',
  /** Un abonnement en cours existe déjà pour ce site (pas de second Checkout). */
  alreadySubscribed: 'ALREADY_SUBSCRIBED',
  /** Aucun abonnement Stripe : rien à gérer dans le portail. */
  noSubscription: 'NO_SUBSCRIPTION',
  /** Fonctionnalité réservée à une formule supérieure (403). */
  planRequired: 'PLAN_REQUIRED',
} as const;

export interface CheckoutRequest {
  plan: PlanId;
  interval: BillingInterval;
}

export interface CheckoutResponse {
  /** Page de paiement Stripe Checkout. */
  url: string;
}

/** Parcours du portail client Stripe ouvert directement (sans passer par son accueil). */
export const PORTAL_FLOWS = ['home', 'payment_method', 'change_plan', 'cancel'] as const;
export type PortalFlow = (typeof PORTAL_FLOWS)[number];

export interface PortalRequest {
  flow: PortalFlow;
  /** Formule visée, pour `change_plan`. */
  plan?: PlanId;
  interval?: BillingInterval;
}

export interface PortalResponse {
  url: string;
}

export interface BillingSubscription {
  plan: PlanId;
  interval: BillingInterval;
  status: SubscriptionStatus;
  currentPeriodEnd: IsoDateTime | null;
  /** Résiliation demandée : le site reste en ligne jusqu'à `currentPeriodEnd`. */
  cancelAtPeriodEnd: boolean;
  /** Paiement refusé depuis cette date (relances de Stripe en cours). */
  pastDueSince: IsoDateTime | null;
  card: { brand: string; last4: string; expMonth: number; expYear: number } | null;
}

export interface BillingInvoice {
  id: string;
  number: string | null;
  issuedAt: IsoDateTime;
  amountInclTaxCents: number;
  status: InvoiceStatus;
  /** PDF hébergé par Stripe. */
  pdfUrl: string | null;
}

export interface BillingResponse {
  /** Paiement en ligne configuré (sinon : formule choisie à l'inscription, sans facturation). */
  enabled: boolean;
  /** Formule effective (droits). */
  plan: PlanId | null;
  subscription: BillingSubscription | null;
  invoices: BillingInvoice[];
  /** Adresse de facturation affichée (nom et ville de l'entreprise). */
  billingName: string | null;
  domain: {
    hostname: string;
    status: DomainStatus;
    /** Renouvellement d'un domaine acheté par Weboria (étape 12). */
    renewsOn: IsoDate | null;
    type: DomainType;
    /** Acheté par Weboria et inclus dans la formule. */
    managedByWeboria: boolean;
  } | null;
}

/** Alerte de facturation affichée en bandeau dans le tableau de bord. */
export interface BillingAlert {
  kind: 'past_due' | 'suspended' | 'canceling';
  /** `past_due` : fin de la période de grâce ; `canceling` : fin de la période payée. */
  until: IsoDateTime | null;
}
