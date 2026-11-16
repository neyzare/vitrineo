import {
  BILLING_INTERVALS,
  type BillingInterval,
  type InvoiceStatus,
  PLAN_IDS,
  type PlanId,
  stripeLookupKey,
  type SubscriptionStatus,
} from '@vitrio/shared-types';
import Stripe from 'stripe';

/**
 * Stripe côté serveur (API, worker, script de configuration) : client à version d'API figée,
 * prix retrouvés par `lookup_key` (posés par `tools/stripe/setup.ts`), conversions des objets
 * Stripe en données de la base. Aucun identifiant de prix dans la configuration.
 */

/** Version d'API figée : un changement de format chez Stripe ne casse rien sans mise à jour. */
export const STRIPE_API_VERSION = '2026-08-26.dahlia';

/** Marqueurs posés sur les objets créés par `tools/stripe/setup.ts`. */
export const STRIPE_METADATA = {
  /** Produit d'une formule : `vitrio_plan=pro`. */
  plan: 'vitrio_plan',
  /** Taux de TVA des abonnements : `vitrio_tax=fr_vat_20`. */
  taxRate: 'vitrio_tax',
  /** Configuration du portail client : `vitrio_portal=default`. */
  portal: 'vitrio_portal',
  /** Site d'un objet (client, abonnement, session) : contrôle croisé avec le client Stripe. */
  siteId: 'vitrio_site_id',
  /** Session Checkout de l'inscription : `vitrio_purpose=onboarding`. */
  purpose: 'vitrio_purpose',
  /** Offre d'un code promo créé par l'administration (JSON de `PromoOffer`). */
  promoOffer: 'vitrio_promo_offer',
} as const;

export const FR_VAT_20 = 'fr_vat_20';

export function createStripeClient(secretKey: string): Stripe {
  return new Stripe(secretKey, {
    apiVersion: STRIPE_API_VERSION,
    maxNetworkRetries: 2,
    timeout: 20_000,
    appInfo: { name: 'Vitrio' },
  });
}

export type StripeClient = Stripe;
export { Stripe };

/** Toutes les clés de prix (3 formules × mensuel et annuel). */
export const PRICE_LOOKUP_KEYS = PLAN_IDS.flatMap((plan) =>
  BILLING_INTERVALS.map((interval) => stripeLookupKey(plan, interval)),
);

/** Formule et période d'une clé de prix, `null` pour un prix qui n'est pas à nous. */
export function planFromLookupKey(
  key: string | null | undefined,
): { plan: PlanId; interval: BillingInterval } | null {
  for (const plan of PLAN_IDS) {
    for (const interval of BILLING_INTERVALS) {
      if (stripeLookupKey(plan, interval) === key) return { plan, interval };
    }
  }
  return null;
}

/** Durée de vie du cache des prix, du taux de TVA et du portail (ils changent rarement). */
const CATALOG_TTL_MS = 10 * 60_000;

/**
 * Catalogue Stripe de Vitrio (prix, TVA, portail), lu une fois puis gardé 10 minutes.
 * Un objet manquant signale un `tools/stripe/setup.ts` non lancé : erreur explicite.
 */
export class StripeCatalog {
  private loaded: {
    at: number;
    prices: Map<string, Stripe.Price>;
    taxRateId: string;
    portalId: string;
  } | null = null;

  constructor(private readonly stripe: Stripe) {}

  async priceId(plan: PlanId, interval: BillingInterval): Promise<string> {
    const price = (await this.load()).prices.get(stripeLookupKey(plan, interval));
    if (!price) throw new Error(`Prix Stripe absent : ${stripeLookupKey(plan, interval)}.`);
    return price.id;
  }

  /** Produit Stripe d'une formule (restriction d'un code promo à cette formule). */
  async productId(plan: PlanId): Promise<string> {
    const price = (await this.load()).prices.get(stripeLookupKey(plan, 'MONTH'));
    const product = stripeId(price?.product);
    if (!product) throw new Error(`Produit Stripe absent : ${plan}.`);
    return product;
  }

  async taxRateId(): Promise<string> {
    return (await this.load()).taxRateId;
  }

  async portalConfigurationId(): Promise<string> {
    return (await this.load()).portalId;
  }

  private async load() {
    if (this.loaded && Date.now() - this.loaded.at < CATALOG_TTL_MS) return this.loaded;
    const [prices, taxRates, portals] = await Promise.all([
      this.stripe.prices.list({ lookup_keys: PRICE_LOOKUP_KEYS, active: true, limit: 100 }),
      this.stripe.taxRates.list({ active: true, limit: 100 }),
      this.stripe.billingPortal.configurations.list({ active: true, limit: 100 }),
    ]);
    const taxRate = taxRates.data.find(
      (rate) => rate.metadata?.[STRIPE_METADATA.taxRate] === FR_VAT_20,
    );
    const portal = portals.data.find((config) => config.metadata?.[STRIPE_METADATA.portal]);
    if (prices.data.length < PRICE_LOOKUP_KEYS.length || !taxRate || !portal) {
      throw new Error('Catalogue Stripe incomplet : lancez `pnpm stripe:setup`.');
    }
    this.loaded = {
      at: Date.now(),
      prices: new Map(prices.data.map((price) => [price.lookup_key ?? '', price])),
      taxRateId: taxRate.id,
      portalId: portal.id,
    };
    return this.loaded;
  }
}

const SUBSCRIPTION_STATUSES: Readonly<Record<Stripe.Subscription.Status, SubscriptionStatus>> = {
  trialing: 'TRIALING',
  active: 'ACTIVE',
  past_due: 'PAST_DUE',
  unpaid: 'UNPAID',
  canceled: 'CANCELED',
  incomplete: 'INCOMPLETE',
  incomplete_expired: 'INCOMPLETE_EXPIRED',
  paused: 'PAUSED',
};

export function subscriptionStatus(status: Stripe.Subscription.Status): SubscriptionStatus {
  return SUBSCRIPTION_STATUSES[status];
}

/** Identifiant d'un objet Stripe développé (`expand`) ou non. */
export function stripeId(value: string | { id: string } | null | undefined): string | null {
  if (!value) return null;
  return typeof value === 'string' ? value : value.id;
}

const date = (seconds: number | null | undefined) => (seconds ? new Date(seconds * 1000) : null);

/**
 * Formule et période d'un prix Stripe : la formule vient de la metadata du produit (le prix doit
 * être relu avec `items.data.price.product` développé), la période de sa récurrence. La
 * `lookup_key` ne sert que de repli : un nouveau prix la reprend, les abonnements restés sur
 * l'ancien doivent rester reconnus.
 */
export function planFromPrice(
  price: Stripe.Price,
): { plan: PlanId; interval: BillingInterval } | null {
  const product = typeof price.product === 'object' ? price.product : null;
  const plan = product && 'metadata' in product ? product.metadata?.[STRIPE_METADATA.plan] : null;
  const recurring = price.recurring?.interval;
  if (
    plan &&
    (PLAN_IDS as readonly string[]).includes(plan) &&
    (recurring === 'month' || recurring === 'year')
  ) {
    return { plan: plan as PlanId, interval: recurring === 'month' ? 'MONTH' : 'YEAR' };
  }
  return planFromLookupKey(price.lookup_key);
}

/** Développements nécessaires à `subscriptionData` (formule du produit, carte). */
export const SUBSCRIPTION_EXPAND = [
  'default_payment_method',
  'items.data.price.product',
  'customer.invoice_settings.default_payment_method',
];

/** Abonnement résilié par Stripe faute de paiement (relances épuisées), pas par le client. */
export function canceledForNonPayment(subscription: Stripe.Subscription): boolean {
  return subscription.cancellation_details?.reason === 'payment_failed';
}

/**
 * Données de `Subscription` depuis l'abonnement Stripe relu (avec `SUBSCRIPTION_EXPAND`).
 * `null` pour un abonnement dont le prix n'est pas une formule Vitrio.
 */
export function subscriptionData(subscription: Stripe.Subscription) {
  const item = subscription.items.data[0];
  const planInfo = item ? planFromPrice(item.price) : null;
  if (!item || !planInfo) return null;
  // Carte de l'abonnement, sinon carte par défaut du client (changée dans le portail).
  const customer = typeof subscription.customer === 'object' ? subscription.customer : null;
  const customerMethod =
    customer && 'invoice_settings' in customer
      ? customer.invoice_settings?.default_payment_method
      : null;
  const method =
    typeof subscription.default_payment_method === 'object' && subscription.default_payment_method
      ? subscription.default_payment_method
      : typeof customerMethod === 'object'
        ? customerMethod
        : null;
  const card = method?.card ?? null;
  return {
    plan: planInfo.plan,
    interval: planInfo.interval,
    status: subscriptionStatus(subscription.status),
    stripeSubscriptionId: subscription.id,
    stripePriceId: item.price.id,
    currentPeriodStart: date(item.current_period_start),
    currentPeriodEnd: date(item.current_period_end),
    // Résiliation programmée : en fin de période, ou à une date (`cancel_at`, portail récent).
    cancelAtPeriodEnd: subscription.cancel_at_period_end || !!subscription.cancel_at,
    canceledAt: date(subscription.canceled_at),
    cardBrand: card?.brand ?? null,
    cardLast4: card?.last4 ?? null,
    cardExpMonth: card?.exp_month ?? null,
    cardExpYear: card?.exp_year ?? null,
  };
}

const INVOICE_STATUSES: Readonly<Record<string, InvoiceStatus>> = {
  draft: 'DRAFT',
  open: 'OPEN',
  paid: 'PAID',
  void: 'VOID',
  uncollectible: 'UNCOLLECTIBLE',
};

/** Données de `Invoice` depuis la facture Stripe (montants en centimes). */
export function invoiceData(invoice: Stripe.Invoice) {
  const total = invoice.total;
  const excl = invoice.total_excluding_tax ?? total;
  return {
    stripeInvoiceId: invoice.id,
    number: invoice.number ?? null,
    status: INVOICE_STATUSES[invoice.status ?? 'draft'] ?? 'DRAFT',
    currency: invoice.currency,
    amountExclTaxCents: excl,
    taxCents: total - excl,
    amountInclTaxCents: total,
    issuedAt: date(invoice.status_transitions?.finalized_at) ?? new Date(invoice.created * 1000),
    paidAt: date(invoice.status_transitions?.paid_at),
    pdfUrl: invoice.invoice_pdf ?? null,
  };
}

/** Abonnement Stripe d'une facture (champ déplacé sous `parent` dans les API récentes). */
export function invoiceSubscriptionId(invoice: Stripe.Invoice): string | null {
  return stripeId(invoice.parent?.subscription_details?.subscription);
}
