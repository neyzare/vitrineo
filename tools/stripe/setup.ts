/**
 * Prépare le compte Stripe de Weboria : `pnpm stripe:setup` (mode test par défaut).
 * Idempotent : peut être relancé à chaque changement de prix ou de libellé.
 *
 * - un produit par formule (metadata `weboria_plan`) ;
 * - deux prix HT par formule, mensuel et annuel (lookup_key `weboria_<formule>_<période>`).
 *   Un prix Stripe n'est pas modifiable : un nouveau montant crée un nouveau prix qui reprend
 *   la lookup_key, les abonnements existants gardent l'ancien ;
 * - le taux de TVA de 20 % (hors taxes, metadata `weboria_tax`) ;
 * - la configuration du portail client : moyen de paiement, factures, informations de
 *   facturation, résiliation en fin de période, changement de formule entre nos prix.
 *
 * Réglage manuel restant (tableau de bord Stripe, Paramètres > Facturation > Relances) :
 * relances sur 7 jours, puis résiliation de l'abonnement (voir docs/architecture/abonnement.md).
 */
import 'dotenv/config';
import {
  createStripeClient,
  FR_VAT_20,
  type Stripe,
  STRIPE_METADATA,
} from '@weboria/server-stripe';
import {
  BILLING_INTERVALS,
  PLAN_DETAILS,
  PLAN_IDS,
  PLAN_PRICE_CENTS,
  stripeLookupKey,
} from '@weboria/shared-types';
import { z } from 'zod';

const env = z
  .object({
    STRIPE_SECRET_KEY: z.string().startsWith('sk_', 'STRIPE_SECRET_KEY manquante (sk_test_…).'),
    APP_URL: z.url(),
  })
  .parse(process.env);

const live = process.argv.includes('--live');
if (env.STRIPE_SECRET_KEY.startsWith('sk_live_') && !live) {
  console.error('Clé de production détectée : relancer avec --live pour confirmer.');
  process.exit(1);
}

const stripe = createStripeClient(env.STRIPE_SECRET_KEY);

async function main(): Promise<void> {
  const products = await ensureProducts();
  const prices = await ensurePrices(products);
  const taxRate = await ensureTaxRate();
  const portal = await ensurePortal(products, prices);
  console.log(`\nMode ${env.STRIPE_SECRET_KEY.startsWith('sk_live_') ? 'PRODUCTION' : 'test'}`);
  console.log(`TVA : ${taxRate.id} ; portail : ${portal.id}`);
  for (const [key, price] of prices) console.log(`${key.padEnd(24)} ${price.id}`);
}

/** Un produit par formule, retrouvé par sa metadata (libellés tenus à jour). */
async function ensureProducts(): Promise<Map<string, Stripe.Product>> {
  const existing = await stripe.products.list({ active: true, limit: 100 });
  const result = new Map<string, Stripe.Product>();
  for (const plan of PLAN_IDS) {
    const details = PLAN_DETAILS[plan];
    const fields = {
      name: `Weboria ${details.label}`,
      description: details.tagline,
      metadata: { [STRIPE_METADATA.plan]: plan },
    };
    const found = existing.data.find((product) => product.metadata[STRIPE_METADATA.plan] === plan);
    const product = found
      ? await stripe.products.update(found.id, fields)
      : await stripe.products.create(fields);
    console.log(`${found ? 'Produit à jour' : 'Produit créé'} : ${product.name}`);
    result.set(plan, product);
  }
  return result;
}

/** Deux prix HT par formule, retrouvés par lookup_key ; nouveau prix si le montant change. */
async function ensurePrices(
  products: Map<string, Stripe.Product>,
): Promise<Map<string, Stripe.Price>> {
  const keys = PLAN_IDS.flatMap((plan) => BILLING_INTERVALS.map((i) => stripeLookupKey(plan, i)));
  const existing = await stripe.prices.list({ lookup_keys: keys, active: true, limit: 100 });
  const result = new Map<string, Stripe.Price>();
  for (const plan of PLAN_IDS) {
    for (const interval of BILLING_INTERVALS) {
      const key = stripeLookupKey(plan, interval);
      const amount = PLAN_PRICE_CENTS[plan][interval];
      const product = products.get(plan);
      if (!product) throw new Error(`Produit absent : ${plan}.`);
      const found = existing.data.find((price) => price.lookup_key === key);
      if (found && found.unit_amount === amount && found.product === product.id) {
        result.set(key, found);
        continue;
      }
      const price = await stripe.prices.create({
        product: product.id,
        currency: 'eur',
        unit_amount: amount,
        tax_behavior: 'exclusive',
        recurring: { interval: interval === 'MONTH' ? 'month' : 'year' },
        lookup_key: key,
        // Reprend la clé d'un ancien prix : les nouveaux abonnements prennent ce prix.
        transfer_lookup_key: true,
        nickname: `${PLAN_DETAILS[plan].label} ${interval === 'MONTH' ? 'mensuel' : 'annuel'}`,
      });
      console.log(`Prix créé : ${key} (${amount / 100} € HT)`);
      result.set(key, price);
    }
  }
  return result;
}

async function ensureTaxRate(): Promise<Stripe.TaxRate> {
  const rates = await stripe.taxRates.list({ active: true, limit: 100 });
  const found = rates.data.find((rate) => rate.metadata?.[STRIPE_METADATA.taxRate] === FR_VAT_20);
  if (found) return found;
  const rate = await stripe.taxRates.create({
    display_name: 'TVA',
    description: 'TVA 20 %',
    percentage: 20,
    inclusive: false,
    country: 'FR',
    jurisdiction: 'FR',
    tax_type: 'vat',
    metadata: { [STRIPE_METADATA.taxRate]: FR_VAT_20 },
  });
  console.log('Taux de TVA créé : 20 %');
  return rate;
}

/** Portail client : tout sauf la création de compte, formules limitées à nos prix. */
async function ensurePortal(
  products: Map<string, Stripe.Product>,
  prices: Map<string, Stripe.Price>,
): Promise<Stripe.BillingPortal.Configuration> {
  const params = {
    business_profile: { headline: 'Weboria : gérez votre abonnement' },
    default_return_url: `${env.APP_URL.replace(/\/+$/, '')}/abonnement`,
    features: {
      customer_update: {
        enabled: true,
        allowed_updates: ['name', 'email', 'address', 'tax_id'] as (
          'name' | 'email' | 'address' | 'tax_id'
        )[],
      },
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
      subscription_cancel: {
        enabled: true,
        mode: 'at_period_end' as const,
        cancellation_reason: {
          enabled: true,
          options: ['too_expensive', 'missing_features', 'unused', 'other'] as (
            'too_expensive' | 'missing_features' | 'unused' | 'other'
          )[],
        },
      },
      subscription_update: {
        enabled: true,
        default_allowed_updates: ['price'] as 'price'[],
        // Montée en gamme facturée tout de suite (les droits suivent immédiatement).
        proration_behavior: 'always_invoice' as const,
        products: PLAN_IDS.map((plan) => ({
          product: products.get(plan)?.id ?? '',
          prices: BILLING_INTERVALS.map((i) => prices.get(stripeLookupKey(plan, i))?.id ?? ''),
        })),
      },
    },
    metadata: { [STRIPE_METADATA.portal]: 'default' },
  };
  const existing = await stripe.billingPortal.configurations.list({ active: true, limit: 100 });
  const found = existing.data.find((config) => config.metadata?.[STRIPE_METADATA.portal]);
  const portal = found
    ? await stripe.billingPortal.configurations.update(found.id, params)
    : await stripe.billingPortal.configurations.create(params);
  console.log(`${found ? 'Portail à jour' : 'Portail créé'}`);
  return portal;
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
