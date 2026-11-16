import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '@vitrio/server-prisma';
import { invoiceData, Stripe, STRIPE_METADATA } from '@vitrio/server-stripe';
import {
  ACCESS_STATUSES,
  type AdminInvoice,
  type AdminOverviewResponse,
  type AdminPromoCode,
  type AdminSubscriber,
  BILLING_ERRORS,
  BILLING_INTERVALS,
  type CreateInvoiceRequest,
  type CreatePromoCodeRequest,
  PLAN_DETAILS,
  PLAN_IDS,
  PLAN_PRICE_CENTS,
  PROMO_MAX_MONTHS,
  promoDiscount,
  type PromoOffer,
} from '@vitrio/shared-types';
import { STRIPE, type StripeContext } from '../billing/stripe.module';

const DAY_MS = 86_400_000;
const ACCESS = [...ACCESS_STATUSES];

/**
 * Espace d'administration de Vitrio : chiffres de l'activité, abonnés, codes promo.
 * Seul service qui lit les tables métier tous sites confondus (pas de filtre `siteId`) : il
 * n'est joignable que derrière l'AdminGuard, et ne fait que lire la base. Les codes promo
 * vivent dans Stripe (coupon + code promotionnel), sans copie en base.
 */
@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(STRIPE) private readonly stripe: StripeContext | null,
  ) {}

  async overview(now = new Date()): Promise<AdminOverviewResponse> {
    const since30 = new Date(now.getTime() - 30 * DAY_MS);
    // Début du mois, 11 mois plus tôt (marge d'un jour : les mois sont comptés à l'heure de Paris).
    const since12 = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 0));
    const access = { status: { in: ACCESS } };
    const [groups, pastDue, canceling, newLast30Days, canceledLast30Days, onboarding, revenue] =
      await Promise.all([
        this.prisma.subscription.groupBy({
          by: ['plan', 'interval'],
          where: access,
          _count: { _all: true },
        }),
        this.prisma.subscription.count({ where: { status: 'PAST_DUE' } }),
        this.prisma.subscription.count({ where: { ...access, cancelAtPeriodEnd: true } }),
        this.prisma.subscription.count({ where: { ...access, createdAt: { gte: since30 } } }),
        this.prisma.subscription.count({
          where: { status: 'CANCELED', canceledAt: { gte: since30 } },
        }),
        this.prisma.site.count({ where: { status: 'ONBOARDING' } }),
        this.prisma.$queryRaw<{ month: string; total: bigint }[]>`
          SELECT to_char("paidAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Europe/Paris', 'YYYY-MM') AS month,
                 SUM("amountExclTaxCents") AS total
          FROM "Invoice"
          WHERE status = 'PAID' AND "paidAt" >= ${since12}
          GROUP BY 1`,
      ]);

    const byPlan = { essentiel: 0, pro: 0, premium: 0 };
    const byInterval = { MONTH: 0, YEAR: 0 };
    let mrrCents = 0;
    for (const group of groups) {
      const count = group._count._all;
      byPlan[group.plan] += count;
      byInterval[group.interval] += count;
      const price = PLAN_PRICE_CENTS[group.plan][group.interval];
      mrrCents += count * (group.interval === 'YEAR' ? Math.round(price / 12) : price);
    }
    const totals = new Map(revenue.map((row) => [row.month, Number(row.total)]));
    const revenueByMonth = Array.from({ length: 12 }, (_, index) => {
      const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11 + index, 1))
        .toISOString()
        .slice(0, 7);
      return { month, amountExclTaxCents: totals.get(month) ?? 0 };
    });
    return {
      mrrCents,
      subscribers: groups.reduce((sum, group) => sum + group._count._all, 0),
      byPlan,
      byInterval,
      pastDue,
      canceling,
      newLast30Days,
      canceledLast30Days,
      onboarding,
      revenueByMonth,
    };
  }

  async subscribers(): Promise<AdminSubscriber[]> {
    const rows = await this.prisma.subscription.findMany({
      orderBy: { createdAt: 'desc' },
      // ponytail: liste entière filtrée dans le navigateur ; pagination et recherche côté
      // serveur au-delà de 1 000 abonnements.
      take: 1000,
      select: {
        plan: true,
        interval: true,
        status: true,
        createdAt: true,
        currentPeriodEnd: true,
        cancelAtPeriodEnd: true,
        site: {
          select: {
            id: true,
            name: true,
            slug: true,
            members: {
              where: { role: 'OWNER' },
              take: 1,
              select: { user: { select: { firstName: true, lastName: true, email: true } } },
            },
          },
        },
      },
    });
    return rows.map(({ site, ...subscription }) => {
      const owner = site.members[0]?.user ?? null;
      return {
        siteId: site.id,
        siteName: site.name,
        slug: site.slug,
        ownerName: owner ? `${owner.firstName} ${owner.lastName}`.trim() : null,
        ownerEmail: owner?.email ?? null,
        plan: subscription.plan,
        interval: subscription.interval,
        status: subscription.status,
        subscribedAt: subscription.createdAt.toISOString(),
        currentPeriodEnd: subscription.currentPeriodEnd?.toISOString() ?? null,
        cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
      };
    });
  }

  /** Factures émises (brouillons exclus), de tous les clients ou d'un seul. */
  async invoices(siteId?: string): Promise<AdminInvoice[]> {
    const rows = await this.prisma.invoice.findMany({
      where: { siteId, status: { not: 'DRAFT' } },
      orderBy: { issuedAt: 'desc' },
      // ponytail: les 1 000 plus récentes, filtrées dans le navigateur ; pagination au-delà.
      take: 1000,
      select: {
        stripeInvoiceId: true,
        siteId: true,
        number: true,
        status: true,
        issuedAt: true,
        paidAt: true,
        amountExclTaxCents: true,
        taxCents: true,
        amountInclTaxCents: true,
        pdfUrl: true,
        site: { select: { name: true } },
      },
    });
    return rows.map(({ site, stripeInvoiceId, issuedAt, paidAt, ...invoice }) => ({
      ...invoice,
      id: stripeInvoiceId,
      siteName: site.name,
      issuedAt: issuedAt.toISOString(),
      paidAt: paidAt?.toISOString() ?? null,
    }));
  }

  /**
   * Facture ponctuelle (prestation hors abonnement) émise par Stripe sur le client du site :
   * numérotée dans la même série que les abonnements, TVA de 20 %, payable en ligne sous
   * 30 jours. Elle rejoint la base par les webhooks, comme toute facture. Une facture émise ne
   * se supprime pas : elle s'annule par un avoir, dans Stripe.
   */
  async createInvoice(siteId: string, request: CreateInvoiceRequest): Promise<AdminInvoice> {
    const stripe = this.require();
    const site = await this.prisma.site.findUnique({
      where: { id: siteId },
      select: { name: true, stripeCustomerId: true },
    });
    if (!site) throw new NotFoundException();
    if (!site.stripeCustomerId) {
      throw new ConflictException('Ce client n’a pas encore de compte de paiement Stripe.');
    }
    const draft = await stripe.client.invoices.create({
      customer: site.stripeCustomerId,
      collection_method: 'send_invoice',
      days_until_due: 30,
      default_tax_rates: [await stripe.catalog.taxRateId()],
      // Rien d'autre que la ligne ci-dessous (pas d'éléments en attente du client).
      pending_invoice_items_behavior: 'exclude',
      auto_advance: false,
      metadata: { [STRIPE_METADATA.siteId]: siteId },
    });
    await stripe.client.invoices.addLines(draft.id, {
      lines: [{ amount: request.amountExclTaxCents, description: request.description }],
    });
    let invoice = await stripe.client.invoices.finalizeInvoice(draft.id);
    if (request.send) invoice = await stripe.client.invoices.sendInvoice(draft.id);
    const data = invoiceData(invoice);
    return {
      id: data.stripeInvoiceId,
      siteId,
      siteName: site.name,
      number: data.number,
      status: data.status,
      issuedAt: data.issuedAt.toISOString(),
      paidAt: data.paidAt?.toISOString() ?? null,
      amountExclTaxCents: data.amountExclTaxCents,
      taxCents: data.taxCents,
      amountInclTaxCents: data.amountInclTaxCents,
      pdfUrl: data.pdfUrl,
    };
  }

  async promoCodes(): Promise<AdminPromoCode[]> {
    // ponytail: les 100 codes les plus récents ; pagination Stripe au-delà.
    const codes = await this.require().client.promotionCodes.list({ limit: 100 });
    return codes.data.map(toPromoCode);
  }

  /**
   * Crée le coupon (la remise, restreinte au produit de la formule) puis le code que le client
   * saisit sur la page de paiement. Un code d'une formule ou d'une période, utilisé sur une
   * autre période de la même formule, ne retire jamais plus que le montant prévu ici.
   */
  async createPromoCode(request: CreatePromoCodeRequest): Promise<AdminPromoCode> {
    const stripe = this.require();
    const offer: PromoOffer = {
      plan: request.plan,
      interval: request.interval,
      priceCents: request.priceCents,
      months: request.months,
    };
    const discount = promoDiscount(offer);
    if (!discount) {
      throw new BadRequestException(
        'Le prix de l’offre doit être inférieur au prix de la formule.',
      );
    }
    const expiresAt = request.expiresOn ? Date.parse(`${request.expiresOn}T23:59:59Z`) : null;
    if (expiresAt !== null && !(expiresAt > Date.now())) {
      throw new BadRequestException('La date de fin doit être dans le futur.');
    }
    const euros = (request.priceCents / 100).toLocaleString('fr-FR');
    const period = request.interval === 'YEAR' ? 'annuel' : 'mensuel';
    const coupon = await stripe.client.coupons.create({
      // Nom affiché au client sur la page de paiement et la facture (40 caractères au plus).
      name: `${request.months} mois à ${euros} € - ${PLAN_DETAILS[request.plan].label} ${period}`,
      amount_off: discount.amountOffCents,
      currency: 'eur',
      ...(discount.repeatMonths
        ? { duration: 'repeating', duration_in_months: discount.repeatMonths }
        : { duration: 'once' }),
      applies_to: { products: [await stripe.catalog.productId(request.plan)] },
    });
    try {
      const code = await stripe.client.promotionCodes.create({
        promotion: { type: 'coupon', coupon: coupon.id },
        code: request.code,
        max_redemptions: request.maxRedemptions,
        expires_at: expiresAt === null ? undefined : Math.floor(expiresAt / 1000),
        restrictions: { first_time_transaction: request.newCustomersOnly },
        metadata: { [STRIPE_METADATA.promoOffer]: JSON.stringify(offer) },
      });
      return toPromoCode(code);
    } catch (error) {
      // Pas de coupon orphelin si le code est refusé (déjà pris, le plus souvent).
      await stripe.client.coupons.del(coupon.id).catch(() => null);
      if (error instanceof Stripe.errors.StripeInvalidRequestError) {
        throw new ConflictException(
          'Ce code existe déjà, ou Stripe le refuse. Choisissez-en un autre.',
        );
      }
      throw error;
    }
  }

  /** Désactive ou réactive un code (les remises déjà accordées continuent). */
  async setPromoCodeActive(id: string, active: boolean): Promise<AdminPromoCode> {
    try {
      return toPromoCode(await this.require().client.promotionCodes.update(id, { active }));
    } catch (error) {
      if (error instanceof Stripe.errors.StripeInvalidRequestError) {
        throw new ConflictException('Ce code ne peut plus être modifié (expiré ou épuisé).');
      }
      throw error;
    }
  }

  private require(): StripeContext {
    if (!this.stripe) {
      throw new ConflictException({
        message: 'Le paiement en ligne n’est pas configuré : pas de codes promo.',
        code: BILLING_ERRORS.disabled,
      });
    }
    return this.stripe;
  }
}

function toPromoCode(code: Stripe.PromotionCode): AdminPromoCode {
  return {
    id: code.id,
    code: code.code,
    active: code.active,
    offer: parseOffer(code.metadata?.[STRIPE_METADATA.promoOffer]),
    timesRedeemed: code.times_redeemed,
    maxRedemptions: code.max_redemptions,
    expiresAt: code.expires_at ? new Date(code.expires_at * 1000).toISOString() : null,
    newCustomersOnly: code.restrictions.first_time_transaction,
    createdAt: new Date(code.created * 1000).toISOString(),
  };
}

/** Offre relue de la metadata Stripe (modifiable dans leur tableau de bord : revalidée). */
function parseOffer(raw: string | undefined): PromoOffer | null {
  try {
    const offer = JSON.parse(raw ?? 'null') as Partial<PromoOffer> | null;
    return offer &&
      PLAN_IDS.includes(offer.plan as never) &&
      BILLING_INTERVALS.includes(offer.interval as never) &&
      Number.isInteger(offer.priceCents) &&
      Number.isInteger(offer.months) &&
      (offer.months as number) >= 1 &&
      (offer.months as number) <= PROMO_MAX_MONTHS
      ? (offer as PromoOffer)
      : null;
  } catch {
    return null;
  }
}
