import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '@weboria/server-prisma';
import {
  BILLING_JOBS,
  type BillingNotificationJob,
  billingNotificationJobId,
  NOTIFICATION_JOBS,
  type ProcessStripeEventJob,
  purgeSiteCacheOptions,
  QUEUES,
  SITE_CACHE_KEYS,
  SITE_JOBS,
  stripeEventJobId,
} from '@weboria/server-queues';
import {
  BILLING_GRACE_DAYS,
  invoiceData,
  canceledForNonPayment,
  invoiceSubscriptionId,
  type Stripe,
  SUBSCRIPTION_EXPAND,
  STRIPE_METADATA,
  stripeId,
  subscriptionData,
} from '@weboria/server-stripe';
import {
  ACCESS_STATUSES,
  type SubscriptionStatus,
  type SuspensionReason,
} from '@weboria/shared-types';
import type { Queue } from 'bullmq';
import type Redis from 'ioredis';
import { WORKER_REDIS } from '../sites/site-cache-purge.service';
import { DomainSyncService } from '../domains/domain-sync.service';
import { InternalApiClient } from './internal-api.client';

export const WORKER_STRIPE = Symbol('WORKER_STRIPE');

/** Abonnement payé : une inscription peut être mise en ligne. */
const PAID: readonly SubscriptionStatus[] = ['ACTIVE', 'TRIALING'];
/**
 * Abonnements qu'un nouvel abonnement peut remplacer (terminé, ou impayé après relances :
 * l'artisan souscrit de nouveau).
 */
const REPLACEABLE: readonly SubscriptionStatus[] = [
  'CANCELED',
  'INCOMPLETE_EXPIRED',
  'UNPAID',
  'INCOMPLETE',
];
/** Abonnement terminé : le site est mis en pause. */
const ENDED: readonly SubscriptionStatus[] = ['CANCELED', 'UNPAID', 'INCOMPLETE_EXPIRED'];

/** Événements non traités au-delà de ce délai : repris par le balayage. */
const SWEEP_GRACE_MS = 2 * 60_000;
/** Au-delà, l'événement reste en erreur pour une reprise manuelle (journal). */
const MAX_ATTEMPTS = 10;
const PENDING_JOB_STATES: readonly string[] = [
  'active',
  'delayed',
  'prioritized',
  'waiting',
  'waiting-children',
];
/** Événements traités gardés 90 jours (diagnostic), puis supprimés. */
const EVENT_RETENTION_DAYS = 90;

interface SiteRef {
  id: string;
  status: string;
  suspendedReason: SuspensionReason | null;
}

/**
 * Traitement des événements Stripe (file `billing`). Chaque objet est relu chez Stripe avant
 * d'écrire en base : l'ordre d'arrivée des webhooks n'a pas d'importance, et un rejeu ne
 * change rien. Le site est retrouvé par son client Stripe (jamais par la seule metadata).
 *
 * Effets sur le site : mise en ligne d'une inscription payée (API interne), pause à la fin de
 * l'abonnement (impayé après relances, résiliation), réactivation au paiement suivant. Toute
 * pause ou réactivation passe par l'outbox de purge du cache (`cachePurgePendingSince`).
 */
@Injectable()
export class StripeSyncService {
  private readonly logger = new Logger(StripeSyncService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(WORKER_STRIPE) private readonly stripe: Stripe | null,
    @Inject(WORKER_REDIS) private readonly redis: Redis,
    private readonly internalApi: InternalApiClient,
    @InjectQueue(QUEUES.sites) private readonly sites: Queue,
    @InjectQueue(QUEUES.notifications)
    private readonly notifications: Queue<BillingNotificationJob>,
    @InjectQueue(QUEUES.billing) private readonly billing: Queue<ProcessStripeEventJob>,
    private readonly domains: DomainSyncService,
  ) {}

  async processEvent({ eventId }: ProcessStripeEventJob): Promise<void> {
    const event = await this.prisma.stripeEvent.findUnique({ where: { id: eventId } });
    if (!event || event.processedAt) return;
    if (!this.stripe) {
      this.logger.warn(`Événement Stripe ${eventId} ignoré : STRIPE_SECRET_KEY absente.`);
      return;
    }
    await this.prisma.stripeEvent.update({
      where: { id: eventId },
      data: { attempts: { increment: 1 } },
    });
    try {
      await this.handle(this.stripe, event.type, event.objectId);
      await this.prisma.stripeEvent.update({
        where: { id: eventId },
        data: { processedAt: new Date(), error: null },
      });
    } catch (error) {
      await this.prisma.stripeEvent.update({
        where: { id: eventId },
        data: { error: String(error).slice(0, 1_000) },
      });
      throw error;
    }
  }

  /**
   * Balayage (toutes les 5 minutes) : événements jamais traités (Redis indisponible à la
   * réception), filet de sécurité des impayés trop anciens, purge du journal.
   */
  async sweep(now = new Date()): Promise<void> {
    const pending = await this.prisma.stripeEvent.findMany({
      where: {
        processedAt: null,
        receivedAt: { lt: new Date(now.getTime() - SWEEP_GRACE_MS) },
        attempts: { lt: MAX_ATTEMPTS },
      },
      select: { id: true, attempts: true },
      take: 100,
    });
    let resumed = 0;
    for (const event of pending) {
      // Job de la réception encore en attente d'une nouvelle tentative : pas de second
      // traitement en parallèle.
      const state = await this.billing.getJobState(stripeEventJobId(event.id));
      if (PENDING_JOB_STATES.includes(state)) continue;
      await this.billing.add(
        BILLING_JOBS.processEvent,
        { eventId: event.id },
        // Nouvel identifiant par reprise : un job en échec garde le sien 24 h. Une seule
        // tentative : le balayage suivant fait office de nouvelle tentative.
        { jobId: `${stripeEventJobId(event.id)}-retry-${event.attempts}`, attempts: 1 },
      );
      resumed++;
    }
    if (resumed) this.logger.warn(`Événements Stripe repris : ${resumed}.`);

    // Filet de sécurité : impayé bien au-delà des relances de Stripe (relances mal réglées),
    // site toujours en ligne. Relu chez Stripe, puis mis en pause s'il est encore impayé.
    if (this.stripe) {
      const overdue = await this.prisma.subscription.findMany({
        where: {
          status: 'PAST_DUE',
          pastDueSince: { lt: new Date(now.getTime() - (BILLING_GRACE_DAYS + 2) * 86_400_000) },
          stripeSubscriptionId: { not: null },
          site: { status: 'ACTIVE' },
        },
        select: { siteId: true, stripeSubscriptionId: true },
        take: 50,
      });
      for (const subscription of overdue) {
        await this.syncSubscription(this.stripe, subscription.stripeSubscriptionId ?? '');
        const current = await this.prisma.subscription.findUnique({
          where: { siteId: subscription.siteId },
          select: { status: true },
        });
        if (current?.status === 'PAST_DUE') {
          this.logger.error(
            `Site ${subscription.siteId} impayé depuis plus de ${BILLING_GRACE_DAYS + 2} jours : mis en pause (vérifier les relances Stripe).`,
          );
          await this.pause(
            subscription.siteId,
            'UNPAID',
            `${subscription.stripeSubscriptionId}-overdue`,
          );
        }
      }
    }

    await this.prisma.stripeEvent.deleteMany({
      where: {
        processedAt: { lt: new Date(now.getTime() - EVENT_RETENTION_DAYS * 86_400_000) },
      },
    });
  }

  private async handle(stripe: Stripe, type: string, objectId: string): Promise<void> {
    if (type === 'checkout.session.completed') {
      const session = await stripe.checkout.sessions.retrieve(objectId);
      const subscriptionId = stripeId(session.subscription);
      if (subscriptionId) await this.syncSubscription(stripe, subscriptionId);
      return;
    }
    if (type.startsWith('customer.subscription.')) {
      await this.syncSubscription(stripe, objectId);
      return;
    }
    if (type.startsWith('invoice.')) await this.syncInvoice(stripe, objectId, type);
  }

  /**
   * Relit l'abonnement chez Stripe et l'écrit en base, puis applique ses effets sur le site.
   * Lecture et écriture de l'abonnement du site se font sous verrou du site : deux événements
   * traités en parallèle (deux workers) ne peuvent pas écrire chacun leur abonnement.
   */
  async syncSubscription(stripe: Stripe, subscriptionId: string): Promise<void> {
    const subscription = await stripe.subscriptions.retrieve(subscriptionId, {
      expand: SUBSCRIPTION_EXPAND,
    });
    const site = await this.siteOf(subscription.customer, subscription.metadata);
    if (!site) return;
    const data = subscriptionData(subscription);
    if (!data) {
      this.logger.warn(`Abonnement ${subscription.id} sans formule Weboria : ignoré.`);
      return;
    }

    const outcome = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "Site" WHERE "id" = ${site.id}::uuid FOR UPDATE`;
      const existing = await tx.subscription.findUnique({
        where: { siteId: site.id },
        select: { stripeSubscriptionId: true, status: true, pastDueSince: true, plan: true },
      });
      const other =
        existing?.stripeSubscriptionId && existing.stripeSubscriptionId !== subscription.id
          ? existing
          : null;
      if (other && !REPLACEABLE.includes(other.status)) {
        // Un autre abonnement est en cours : celui-ci est un doublon (deux Checkout payés).
        return { kind: 'duplicate' as const, keep: other.stripeSubscriptionId };
      }
      if (other && ENDED.includes(data.status)) {
        // Événement tardif d'un ancien abonnement terminé : l'abonnement en base est plus récent.
        return { kind: 'stale' as const };
      }
      const pastDueSince = PAID.includes(data.status)
        ? null
        : ((other ? null : existing?.pastDueSince) ??
          (data.status === 'PAST_DUE' ? new Date() : null));
      await tx.subscription.upsert({
        where: { siteId: site.id },
        update: { ...data, pastDueSince },
        create: { siteId: site.id, ...data, pastDueSince },
      });
      // Droits de la formule rendus par le site (multipage, pages par ville) : outbox de purge
      // posée dans la même transaction, reprise par le balayage si la purge qui suit échoue.
      const entitlementsChanged =
        !existing ||
        existing.plan !== data.plan ||
        ACCESS_STATUSES.includes(existing.status) !== ACCESS_STATUSES.includes(data.status);
      if (entitlementsChanged) {
        await tx.site.updateMany({
          where: { id: site.id },
          data: { cachePurgePendingSince: new Date() },
        });
      }
      return {
        kind: 'saved' as const,
        replaced: other?.stripeSubscriptionId ?? null,
        wasPastDue: !!existing?.pastDueSince,
        entitlementsChanged,
      };
    });

    if (outcome.kind === 'duplicate') {
      // Remboursement tenté même si l'abonnement est déjà résilié : un rejeu après un
      // remboursement en échec doit le retenter (sinon le client reste débité deux fois).
      await this.cancelDuplicate(stripe, subscription, site.id, !ENDED.includes(data.status));
      return;
    }
    if (outcome.kind === 'stale') return;
    // Nouvel abonnement payé qui remplace un abonnement impayé : l'ancien est résilié.
    if (outcome.replaced && PAID.includes(data.status)) {
      await stripe.subscriptions.cancel(outcome.replaced).catch((error: unknown) => {
        this.logger.warn(`Ancien abonnement ${outcome.replaced} non résilié : ${String(error)}`);
      });
    }
    const unpaid =
      data.status === 'UNPAID' || canceledForNonPayment(subscription) || outcome.wasPastDue;
    await this.applySiteStatus(site, data.status, subscription.id, unpaid);
    if (outcome.entitlementsChanged) await this.purgeSite(site.id);
  }

  /**
   * Second abonnement payé pour un site qui en a déjà un : résilié tout de suite et remboursé,
   * puis signalé (journal d'erreur) pour vérification. Rejouable sans risque : un paiement déjà
   * remboursé n'est pas remboursé deux fois (vérifié chez Stripe, la clé d'idempotence
   * n'étant valable que 24 h) ; un remboursement en échec fait échouer le job, qui est retenté.
   */
  private async cancelDuplicate(
    stripe: Stripe,
    subscription: Stripe.Subscription,
    siteId: string,
    active: boolean,
  ): Promise<void> {
    if (active) await stripe.subscriptions.cancel(subscription.id);
    const invoiceId = stripeId(subscription.latest_invoice);
    let refunded = false;
    if (invoiceId) {
      const invoice = await stripe.invoices.retrieve(invoiceId, { expand: ['payments'] });
      for (const payment of invoice.payments?.data ?? []) {
        const intent = stripeId(payment.payment.payment_intent);
        if (payment.status !== 'paid' || !intent) continue;
        const existing = await stripe.refunds.list({ payment_intent: intent, limit: 1 });
        if (
          existing.data.some((refund) => refund.status !== 'failed' && refund.status !== 'canceled')
        ) {
          continue;
        }
        await stripe.refunds.create(
          { payment_intent: intent, reason: 'duplicate' },
          { idempotencyKey: `refund-duplicate-${subscription.id}-${intent}` },
        );
        refunded = true;
      }
    }
    this.logger.error(
      `Abonnement en double ${subscription.id} résilié pour le site ${siteId}${refunded ? ' et remboursé' : ' (aucun paiement à rembourser)'}.`,
    );
  }

  private async syncInvoice(stripe: Stripe, invoiceId: string, type: string): Promise<void> {
    const invoice = await stripe.invoices.retrieve(invoiceId);
    const site = await this.siteOf(invoice.customer, null);
    if (!site) return;
    const subscriptionId = invoiceSubscriptionId(invoice);
    const current = subscriptionId
      ? await this.prisma.subscription.findUnique({
          where: { siteId: site.id },
          select: { id: true, pastDueSince: true, stripeSubscriptionId: true, status: true },
        })
      : null;
    if (
      subscriptionId &&
      current?.stripeSubscriptionId &&
      current.stripeSubscriptionId !== subscriptionId &&
      !REPLACEABLE.includes(current.status)
    ) {
      // Facture d'un abonnement en double : ni affichée ni comptée (domaine inclus). La relecture
      // de l'abonnement le résilie et le rembourse.
      await this.syncSubscription(stripe, subscriptionId);
      return;
    }
    const subscription = current?.stripeSubscriptionId === subscriptionId ? current : null;
    const data = invoiceData(invoice);
    // Abonnement rattaché dès qu'il est connu (facture traitée avant son abonnement).
    const link = subscription ? { subscriptionId: subscription.id } : {};
    await this.prisma.invoice.upsert({
      where: { stripeInvoiceId: data.stripeInvoiceId },
      update: { ...data, ...link },
      create: { siteId: site.id, subscriptionId: subscription?.id ?? null, ...data },
    });

    if (type === 'invoice.payment_failed' && subscription) {
      if (!subscription.pastDueSince) {
        await this.prisma.subscription.update({
          where: { id: subscription.id },
          data: { pastDueSince: new Date() },
        });
      }
      await this.notifications.add(
        NOTIFICATION_JOBS.paymentFailed,
        { siteId: site.id, reference: invoice.id },
        { jobId: billingNotificationJobId.paymentFailed(invoice.id) },
      );
    }
    // Statut de l'abonnement (impayé, de nouveau actif) : relu à chaque facture.
    if (subscriptionId) await this.syncSubscription(stripe, subscriptionId);
    // Premier paiement : le domaine inclus choisi à l'inscription est commandé sans attendre.
    if (data.status === 'PAID') await this.domains.resumeRegistrations(site.id);
  }

  /**
   * Site du client Stripe. La metadata `weboria_site_id`, quand elle existe, doit désigner le
   * même site : sinon l'événement est refusé (journalisé), jamais appliqué à un autre site.
   */
  private async siteOf(
    customer: string | { id: string } | null,
    metadata: Stripe.Metadata | null,
  ): Promise<SiteRef | null> {
    const customerId = stripeId(customer);
    if (!customerId) return null;
    const site = await this.prisma.site.findUnique({
      where: { stripeCustomerId: customerId },
      select: { id: true, status: true, suspendedReason: true },
    });
    if (!site) {
      this.logger.warn(`Client Stripe ${customerId} inconnu : événement ignoré.`);
      return null;
    }
    const claimed = metadata?.[STRIPE_METADATA.siteId];
    if (claimed && claimed !== site.id) {
      this.logger.error(
        `Client Stripe ${customerId} du site ${site.id}, metadata pour ${claimed} : événement refusé.`,
      );
      return null;
    }
    return site;
  }

  private async applySiteStatus(
    site: SiteRef,
    status: SubscriptionStatus,
    subscriptionId: string,
    unpaid: boolean,
  ): Promise<void> {
    // Inscription payée : mise en ligne (idempotente) par l'API, seule à publier.
    if (site.status === 'ONBOARDING' && PAID.includes(status)) {
      await this.internalApi.launchOnboarding(site.id);
      return;
    }
    // Seul un vrai paiement réactive (jamais un abonnement encore en relance).
    if (PAID.includes(status) && site.status === 'SUSPENDED' && site.suspendedReason) {
      await this.setSuspension(site.id, null);
      this.logger.log(`Site ${site.id} réactivé (abonnement ${status}).`);
      return;
    }
    if (ENDED.includes(status) && site.status === 'ACTIVE') {
      await this.pause(site.id, unpaid ? 'UNPAID' : 'CANCELED', `${subscriptionId}-${status}`);
    }
  }

  /** Met le site en pause et prévient les propriétaires (une fois par référence). */
  private async pause(siteId: string, reason: SuspensionReason, reference: string): Promise<void> {
    await this.setSuspension(siteId, reason);
    await this.notifications.add(
      NOTIFICATION_JOBS.sitePaused,
      { siteId, reference },
      { jobId: billingNotificationJobId.sitePaused(reference) },
    );
    this.logger.log(`Site ${siteId} mis en pause (${reason}).`);
  }

  /**
   * Met un site en pause (`reason`) ou le réactive (`null`), puis purge son cache : clés Redis
   * tout de suite (hôtes compris : un hôte en cache « en ligne » ne doit plus l'être), CDN par
   * le job de purge, avec l'outbox en cas de perte du job.
   */
  private async setSuspension(siteId: string, reason: SuspensionReason | null): Promise<void> {
    const now = new Date();
    const { count } = await this.prisma.site.updateMany({
      where: {
        id: siteId,
        ...(reason
          ? { status: 'ACTIVE' }
          : { status: 'SUSPENDED', suspendedReason: { not: null } }),
      },
      data: reason
        ? { status: 'SUSPENDED', suspendedReason: reason, cachePurgePendingSince: now }
        : { status: 'ACTIVE', suspendedReason: null, cachePurgePendingSince: now },
    });
    if (count) await this.purgeSite(siteId);
  }

  /**
   * Purge du rendu d'un site : Redis tout de suite (hôtes compris), CDN par le job de purge.
   * L'appelant a posé l'outbox (`cachePurgePendingSince`) dans sa transaction.
   */
  private async purgeSite(siteId: string): Promise<void> {
    const domains = await this.prisma.domain.findMany({
      where: { siteId },
      select: { hostname: true },
    });
    await this.redis.del(
      SITE_CACHE_KEYS.content(siteId),
      ...domains.map((domain) => SITE_CACHE_KEYS.host(domain.hostname)),
    );
    await this.sites.add(SITE_JOBS.purgeCache, { siteId }, purgeSiteCacheOptions(siteId));
  }
}
