import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '@weboria/server-prisma';
import { STRIPE_METADATA, type Stripe } from '@weboria/server-stripe';
import { legalAnswersSchema, parseSiteContent } from '@weboria/site-schema';
import {
  BILLING_ERRORS,
  type BillingAlert,
  type BillingResponse,
  type CheckoutRequest,
  type CheckoutResponse,
  type PortalRequest,
  type PortalResponse,
  type SubscriptionStatus,
} from '@weboria/shared-types';
import type { ApiEnv } from '../config/env';
import { canonicalHostname, SITE_DOMAIN_SELECT } from '../sites/site-hosts';
import { sitePlan, SITE_PLAN_SELECT } from './site-plan';
import { STRIPE, type StripeContext } from './stripe.module';

/**
 * Abonnements qui empêchent d'en ouvrir un autre (un seul abonnement par site). Un abonnement
 * impayé après relances (`UNPAID`) peut être remplacé : le nouveau, une fois payé, le résilie.
 */
const OPEN_STATUSES: readonly SubscriptionStatus[] = [
  'TRIALING',
  'ACTIVE',
  'PAST_DUE',
  'INCOMPLETE',
  'PAUSED',
];
/** Mêmes statuts, côté Stripe. */
const STRIPE_OPEN: ReadonlySet<string> = new Set([
  'trialing',
  'active',
  'past_due',
  'incomplete',
  'paused',
]);
/** Abonnements terminés : plus rien à gérer dans le portail. */
const ENDED_STATUSES: readonly SubscriptionStatus[] = ['CANCELED', 'INCOMPLETE_EXPIRED'];

/** Durée des relances de Stripe après un paiement refusé (réglage du compte Stripe). */
export const BILLING_GRACE_DAYS = 7;

export type CheckoutPurpose = 'onboarding' | 'subscribe';

/**
 * Abonnement d'un site : paiement par Stripe Checkout, gestion par le portail client Stripe
 * (moyen de paiement, formule, factures, résiliation), lecture pour l'écran Abonnement.
 * L'état en base n'est écrit que par le traitement des webhooks (worker), jamais ici.
 * `siteId` vient toujours du SiteAccessGuard.
 */
/** Métadonnée de la session de paiement : demande (raison, formule, périodicité). */
const CHECKOUT_OFFER_KEY = 'weboria_offer';

@Injectable()
export class BillingService {
  private readonly appUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(STRIPE) private readonly stripe: StripeContext | null,
    config: ConfigService<ApiEnv, true>,
  ) {
    this.appUrl = config.get('APP_URL', { infer: true });
  }

  get enabled(): boolean {
    return this.stripe !== null;
  }

  /**
   * Page de paiement Stripe Checkout pour un abonnement. Refusée si le site en a déjà un en
   * cours (double clic, deux onglets) : un seul abonnement par site.
   */
  async checkout(
    siteId: string,
    email: string,
    request: CheckoutRequest,
    purpose: CheckoutPurpose,
  ): Promise<CheckoutResponse> {
    const stripe = this.require();
    const [existing, site] = await Promise.all([
      this.prisma.subscription.findUnique({ where: { siteId }, select: { status: true } }),
      this.prisma.site.findUniqueOrThrow({ where: { id: siteId }, select: { status: true } }),
    ]);
    // Un site en création paie par l'inscription (réponses vérifiées, adresse réservée).
    if (purpose === 'subscribe' && site.status === 'ONBOARDING') {
      throw new ConflictException('Terminez votre inscription pour souscrire.');
    }
    if (existing && OPEN_STATUSES.includes(existing.status)) throw alreadySubscribed();
    const customer = await this.ensureCustomer(siteId, email);
    // Vérifié aussi chez Stripe : la base n'est à jour qu'après les webhooks.
    const [subscriptions, sessions] = await Promise.all([
      stripe.client.subscriptions.list({ customer, status: 'all', limit: 20 }),
      stripe.client.checkout.sessions.list({ customer, status: 'open', limit: 20 }),
    ]);
    if (subscriptions.data.some((item) => STRIPE_OPEN.has(item.status))) throw alreadySubscribed();
    // Même demande déjà ouverte (double clic, retour arrière) : la même page de paiement, plutôt
    // qu'une page expirée par la demande suivante.
    const offer = `${purpose}:${request.plan}:${request.interval}`;
    const same = sessions.data.find(
      (open) => open.metadata?.[CHECKOUT_OFFER_KEY] === offer && open.url,
    );
    if (same?.url) return { url: same.url };
    // Une seule page de paiement ouverte par site : les précédentes (autre onglet, autre
    // formule) ne peuvent plus aboutir à un second abonnement.
    await Promise.all(
      sessions.data.map((open) =>
        stripe.client.checkout.sessions.expire(open.id).catch(() => null),
      ),
    );
    const [price, taxRate] = await Promise.all([
      stripe.catalog.priceId(request.plan, request.interval),
      stripe.catalog.taxRateId(),
    ]);
    const metadata = { [STRIPE_METADATA.siteId]: siteId, [STRIPE_METADATA.purpose]: purpose };
    const session = await stripe.client.checkout.sessions.create(
      {
        mode: 'subscription',
        customer,
        client_reference_id: siteId,
        locale: 'fr',
        line_items: [{ price, quantity: 1 }],
        subscription_data: { metadata, default_tax_rates: [taxRate] },
        // Weboria facture lui-même (TVA française par taux explicite) : pas de « Managed
        // Payments », que Stripe active par défaut sur les nouveaux comptes et qui refuse les
        // taux de TVA fournis.
        managed_payments: { enabled: false },
        // Offre demandée, pour reconnaître une page déjà ouverte pour la même demande.
        metadata: { ...metadata, [CHECKOUT_OFFER_KEY]: offer },
        // Factures conformes (B2B) : adresse obligatoire, numéro de TVA proposé.
        billing_address_collection: 'required',
        tax_id_collection: { enabled: true },
        customer_update: { address: 'auto', name: 'auto' },
        success_url:
          purpose === 'onboarding'
            ? `${this.appUrl}/inscription/paiement?site=${siteId}&session_id={CHECKOUT_SESSION_ID}`
            : `${this.appUrl}/abonnement?paiement=ok`,
        cancel_url:
          purpose === 'onboarding'
            ? `${this.appUrl}/inscription/formule?paiement=annule`
            : `${this.appUrl}/abonnement`,
      },
      // Même demande dans la même minute (double clic) : même session.
      {
        idempotencyKey: `checkout-${siteId}-${purpose}-${request.plan}-${request.interval}-${Math.floor(Date.now() / 60_000)}`,
      },
    );
    if (!session.url) throw new ServiceUnavailableException('Paiement indisponible. Réessayez.');
    return { url: session.url };
  }

  /** Portail client Stripe, ouvert directement sur le parcours demandé. */
  async portal(siteId: string, request: PortalRequest): Promise<PortalResponse> {
    const stripe = this.require();
    const site = await this.prisma.site.findUniqueOrThrow({
      where: { id: siteId },
      select: {
        stripeCustomerId: true,
        subscription: { select: { stripeSubscriptionId: true, status: true } },
      },
    });
    const ended = !site.subscription || ENDED_STATUSES.includes(site.subscription.status);
    const subscriptionId = ended ? null : site.subscription?.stripeSubscriptionId;
    if (!site.stripeCustomerId || (request.flow !== 'home' && !subscriptionId)) {
      throw new ConflictException({
        message: 'Aucun abonnement à gérer pour ce site.',
        code: BILLING_ERRORS.noSubscription,
      });
    }
    const returnUrl = `${this.appUrl}/abonnement?portail=ok`;
    const afterCompletion = { type: 'redirect' as const, redirect: { return_url: returnUrl } };
    let flow: Stripe.BillingPortal.SessionCreateParams.FlowData | undefined;
    switch (request.flow) {
      case 'payment_method':
        flow = { type: 'payment_method_update', after_completion: afterCompletion };
        break;
      case 'cancel':
        flow = {
          type: 'subscription_cancel',
          subscription_cancel: { subscription: subscriptionId ?? '' },
          after_completion: afterCompletion,
        };
        break;
      case 'change_plan': {
        if (!request.plan || !request.interval) {
          throw new BadRequestException('Choisissez une formule et une période.');
        }
        const subscription = await stripe.client.subscriptions.retrieve(subscriptionId ?? '');
        const item = subscription.items.data[0];
        if (!item) throw new ConflictException('Abonnement sans formule.');
        const price = await stripe.catalog.priceId(request.plan, request.interval);
        if (item.price.id === price) throw new ConflictException('C’est déjà votre formule.');
        flow = {
          type: 'subscription_update_confirm',
          subscription_update_confirm: {
            subscription: subscription.id,
            items: [
              {
                id: item.id,
                price,
                quantity: 1,
              },
            ],
          },
          after_completion: afterCompletion,
        };
        break;
      }
      default:
        flow = undefined;
    }
    const session = await stripe.client.billingPortal.sessions.create({
      customer: site.stripeCustomerId,
      configuration: await stripe.catalog.portalConfigurationId(),
      locale: 'fr',
      return_url: returnUrl,
      flow_data: flow,
    });
    return { url: session.url };
  }

  /** Écran Abonnement : formule, abonnement, moyen de paiement, factures, domaine. */
  async billing(siteId: string): Promise<BillingResponse> {
    const [site, invoices] = await Promise.all([
      this.prisma.site.findUniqueOrThrow({
        where: { id: siteId },
        select: {
          ...SITE_PLAN_SELECT,
          name: true,
          publishedContent: { select: { data: true, schemaVersion: true } },
          domains: { select: { ...SITE_DOMAIN_SELECT, expiresAt: true, managedByWeboria: true } },
          subscription: {
            select: {
              plan: true,
              interval: true,
              status: true,
              currentPeriodEnd: true,
              cancelAtPeriodEnd: true,
              pastDueSince: true,
              cardBrand: true,
              cardLast4: true,
              cardExpMonth: true,
              cardExpYear: true,
            },
          },
        },
      }),
      this.prisma.invoice.findMany({
        where: { siteId, status: { in: ['OPEN', 'PAID', 'UNCOLLECTIBLE'] } },
        orderBy: { issuedAt: 'desc' },
        take: 12,
        select: {
          id: true,
          number: true,
          issuedAt: true,
          amountInclTaxCents: true,
          status: true,
          pdfUrl: true,
        },
      }),
    ]);
    const subscription = site.subscription;
    const legal = legalAnswersSchema.safeParse(
      (site.onboarding as { legal?: unknown } | null)?.legal,
    );
    const hostname = canonicalHostname(site.domains);
    const domain = site.domains.find((item) => item.hostname === hostname);
    return {
      enabled: this.enabled,
      plan: sitePlan(site, this.enabled),
      subscription: subscription
        ? {
            plan: subscription.plan,
            interval: subscription.interval,
            status: subscription.status,
            currentPeriodEnd: subscription.currentPeriodEnd?.toISOString() ?? null,
            cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
            pastDueSince: subscription.pastDueSince?.toISOString() ?? null,
            card:
              subscription.cardBrand && subscription.cardLast4
                ? {
                    brand: subscription.cardBrand,
                    last4: subscription.cardLast4,
                    expMonth: subscription.cardExpMonth ?? 0,
                    expYear: subscription.cardExpYear ?? 0,
                  }
                : null,
          }
        : null,
      invoices: invoices.map((invoice) => ({
        ...invoice,
        issuedAt: invoice.issuedAt.toISOString(),
      })),
      billingName: billingName(site.name, legal.success ? legal.data : null, site.publishedContent),
      domain: domain
        ? {
            hostname: domain.hostname,
            status: domain.status,
            renewsOn: domain.expiresAt?.toISOString().slice(0, 10) ?? null,
            type: domain.type,
            managedByWeboria: domain.managedByWeboria,
          }
        : null,
    };
  }

  /** Client Stripe du site, créé une seule fois (clé d'idempotence, écriture conditionnelle). */
  private async ensureCustomer(siteId: string, email: string): Promise<string> {
    const stripe = this.require();
    const site = await this.prisma.site.findUniqueOrThrow({
      where: { id: siteId },
      select: { name: true, stripeCustomerId: true },
    });
    if (site.stripeCustomerId) return site.stripeCustomerId;
    const customer = await stripe.client.customers.create(
      { email, name: site.name, metadata: { [STRIPE_METADATA.siteId]: siteId } },
      { idempotencyKey: `customer-${siteId}` },
    );
    await this.prisma.site.updateMany({
      where: { id: siteId, stripeCustomerId: null },
      data: { stripeCustomerId: customer.id },
    });
    const saved = await this.prisma.site.findUniqueOrThrow({
      where: { id: siteId },
      select: { stripeCustomerId: true },
    });
    return saved.stripeCustomerId ?? customer.id;
  }

  private require(): StripeContext {
    if (!this.stripe) {
      throw new ConflictException({
        message: 'Le paiement en ligne n’est pas encore disponible.',
        code: BILLING_ERRORS.disabled,
      });
    }
    return this.stripe;
  }
}

/** Alerte de facturation du tableau de bord (coquille). */
export function billingAlert(
  siteStatus: string,
  subscription: {
    status: SubscriptionStatus;
    pastDueSince: Date | null;
    cancelAtPeriodEnd: boolean;
    currentPeriodEnd: Date | null;
  } | null,
): BillingAlert | null {
  if (siteStatus === 'SUSPENDED') return { kind: 'suspended', until: null };
  if (!subscription) return null;
  if (subscription.status === 'PAST_DUE' || subscription.pastDueSince) {
    const since = subscription.pastDueSince ?? new Date();
    return {
      kind: 'past_due',
      until: new Date(since.getTime() + BILLING_GRACE_DAYS * 86_400_000).toISOString(),
    };
  }
  if (subscription.cancelAtPeriodEnd) {
    return { kind: 'canceling', until: subscription.currentPeriodEnd?.toISOString() ?? null };
  }
  return null;
}

function alreadySubscribed(): ConflictException {
  return new ConflictException({
    message: 'Un abonnement est déjà en cours pour ce site.',
    code: BILLING_ERRORS.alreadySubscribed,
  });
}

/**
 * « Plomberie Martin, 45000 Orléans » : ville des mentions légales de l'inscription, sinon de
 * l'adresse du site publié.
 */
function billingName(
  name: string,
  legal: { postalCode: string; city: string } | null,
  published: { data: unknown; schemaVersion: number } | null,
): string {
  const address =
    legal ??
    (published ? parsedAddress(parseSiteContent(published.data, published.schemaVersion)) : null);
  return address ? `${name}, ${address.postalCode} ${address.city}` : name;
}

function parsedAddress(
  parsed: ReturnType<typeof parseSiteContent>,
): { postalCode: string; city: string } | null {
  return parsed.success ? parsed.data.business.address : null;
}
