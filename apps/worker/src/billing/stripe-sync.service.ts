import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '@vitrio/server-prisma';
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
} from '@vitrio/server-queues';
import {
  invoiceData,
  invoiceSubscriptionId,
  type Stripe,
  STRIPE_METADATA,
  stripeId,
  subscriptionData,
} from '@vitrio/server-stripe';
import type { SubscriptionStatus, SuspensionReason } from '@vitrio/shared-types';
import type { Queue } from 'bullmq';
import type Redis from 'ioredis';
import type { WorkerEnv } from '../config/env';
import { WORKER_REDIS } from '../sites/site-cache-purge.service';
import { InternalApiClient } from './internal-api.client';

export const WORKER_STRIPE = Symbol('WORKER_STRIPE');

/** Abonnement payé : une inscription peut être mise en ligne. */
const PAID: readonly SubscriptionStatus[] = ['ACTIVE', 'TRIALING'];
/** Abonnement qui donne accès au site (relances Stripe comprises). */
const ACCESS: readonly SubscriptionStatus[] = ['ACTIVE', 'TRIALING', 'PAST_DUE'];
/** Abonnement terminé : le site est mis en pause. */
const ENDED: readonly SubscriptionStatus[] = ['CANCELED', 'UNPAID', 'INCOMPLETE_EXPIRED'];

/** Événements non traités au-delà de ce délai : repris par le balayage. */
const SWEEP_GRACE_MS = 2 * 60_000;
/** Au-delà, l'événement reste en erreur pour une reprise manuelle (journal). */
const MAX_ATTEMPTS = 10;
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
  private readonly graceDays: number;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(WORKER_STRIPE) private readonly stripe: Stripe | null,
    @Inject(WORKER_REDIS) private readonly redis: Redis,
    private readonly internalApi: InternalApiClient,
    @InjectQueue(QUEUES.sites) private readonly sites: Queue,
    @InjectQueue(QUEUES.notifications)
    private readonly notifications: Queue<BillingNotificationJob>,
    @InjectQueue(QUEUES.billing) private readonly billing: Queue<ProcessStripeEventJob>,
    config: ConfigService<WorkerEnv, true>,
  ) {
    this.graceDays = config.get('BILLING_GRACE_DAYS', { infer: true });
  }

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
    for (const event of pending) {
      await this.billing.add(
        BILLING_JOBS.processEvent,
        { eventId: event.id },
        // Nouvel identifiant par reprise : un job en échec garde le sien 24 h.
        { jobId: `${stripeEventJobId(event.id)}-retry-${event.attempts}` },
      );
    }
    if (pending.length) this.logger.warn(`Événements Stripe repris : ${pending.length}.`);

    // Filet de sécurité : impayé bien au-delà des relances de Stripe, site toujours en ligne.
    if (this.stripe) {
      const overdue = await this.prisma.subscription.findMany({
        where: {
          status: 'PAST_DUE',
          pastDueSince: { lt: new Date(now.getTime() - (this.graceDays + 2) * 86_400_000) },
          stripeSubscriptionId: { not: null },
          site: { status: 'ACTIVE' },
        },
        select: { stripeSubscriptionId: true },
        take: 50,
      });
      for (const subscription of overdue) {
        await this.syncSubscription(this.stripe, subscription.stripeSubscriptionId ?? '');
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

  /** Relit l'abonnement chez Stripe et l'écrit en base, puis applique ses effets sur le site. */
  async syncSubscription(stripe: Stripe, subscriptionId: string): Promise<void> {
    const subscription = await stripe.subscriptions.retrieve(subscriptionId, {
      expand: ['default_payment_method'],
    });
    const site = await this.siteOf(subscription.customer, subscription.metadata);
    if (!site) return;
    const data = subscriptionData(subscription);
    if (!data) {
      this.logger.warn(`Abonnement ${subscription.id} sans formule Vitrio : ignoré.`);
      return;
    }

    const existing = await this.prisma.subscription.findUnique({
      where: { siteId: site.id },
      select: { stripeSubscriptionId: true, status: true, pastDueSince: true },
    });
    // Un second abonnement pour un site qui en a déjà un en cours (deux Checkout payés) :
    // annulé chez Stripe, l'existant est gardé. Remboursement éventuel à faire à la main.
    if (
      existing?.stripeSubscriptionId &&
      existing.stripeSubscriptionId !== subscription.id &&
      !ENDED.includes(existing.status) &&
      existing.status !== 'INCOMPLETE'
    ) {
      if (!ENDED.includes(data.status)) {
        await stripe.subscriptions.cancel(subscription.id);
        this.logger.error(
          `Second abonnement ${subscription.id} annulé pour le site ${site.id} (déjà ${existing.stripeSubscriptionId}) : vérifier un remboursement.`,
        );
      }
      return;
    }

    const pastDueSince = PAID.includes(data.status)
      ? null
      : (existing?.pastDueSince ?? (data.status === 'PAST_DUE' ? new Date() : null));
    await this.prisma.subscription.upsert({
      where: { siteId: site.id },
      update: { ...data, pastDueSince },
      create: { siteId: site.id, ...data, pastDueSince },
    });
    await this.applySiteStatus(site, data.status, subscription.id);
  }

  private async syncInvoice(stripe: Stripe, invoiceId: string, type: string): Promise<void> {
    const invoice = await stripe.invoices.retrieve(invoiceId);
    const site = await this.siteOf(invoice.customer, null);
    if (!site) return;
    const subscriptionId = invoiceSubscriptionId(invoice);
    const subscription = subscriptionId
      ? await this.prisma.subscription.findFirst({
          where: { siteId: site.id, stripeSubscriptionId: subscriptionId },
          select: { id: true, pastDueSince: true },
        })
      : null;
    const data = invoiceData(invoice);
    await this.prisma.invoice.upsert({
      where: { stripeInvoiceId: data.stripeInvoiceId },
      update: data,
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
  }

  /**
   * Site du client Stripe. La metadata `vitrio_site_id`, quand elle existe, doit désigner le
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
  ): Promise<void> {
    // Inscription payée : mise en ligne (idempotente) par l'API, seule à publier.
    if (site.status === 'ONBOARDING' && PAID.includes(status)) {
      await this.internalApi.launchOnboarding(site.id);
      return;
    }
    if (ACCESS.includes(status) && site.status === 'SUSPENDED' && site.suspendedReason) {
      await this.setSuspension(site.id, null);
      this.logger.log(`Site ${site.id} réactivé (abonnement ${status}).`);
      return;
    }
    if (ENDED.includes(status) && site.status === 'ACTIVE') {
      const reason: SuspensionReason = status === 'UNPAID' ? 'UNPAID' : 'CANCELED';
      await this.setSuspension(site.id, reason);
      await this.notifications.add(
        NOTIFICATION_JOBS.sitePaused,
        { siteId: site.id, reference: `${subscriptionId}-${status}` },
        { jobId: billingNotificationJobId.sitePaused(`${subscriptionId}-${status}`) },
      );
      this.logger.log(`Site ${site.id} mis en pause (${reason}).`);
    }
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
    if (!count) return;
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
