import type { DomainSyncService } from '../domains/domain-sync.service';
import type { PrismaService } from '@weboria/server-prisma';
import { NOTIFICATION_JOBS, SITE_JOBS } from '@weboria/server-queues';
import type { Stripe } from '@weboria/server-stripe';
import type { InternalApiClient } from './internal-api.client';
import { StripeSyncService } from './stripe-sync.service';

const SITE_ID = 'site-1';

function stripeSubscription(status: string, overrides: Record<string, unknown> = {}) {
  return {
    id: 'sub_1',
    status,
    customer: 'cus_1',
    metadata: { weboria_site_id: SITE_ID },
    cancel_at_period_end: false,
    canceled_at: null,
    default_payment_method: null,
    items: {
      data: [
        {
          current_period_start: 1_790_000_000,
          current_period_end: 1_792_592_000,
          price: { id: 'price_pro', lookup_key: 'weboria_pro_monthly' },
        },
      ],
    },
    ...overrides,
  };
}

function setup(options: {
  siteStatus?: string;
  suspendedReason?: string | null;
  subscription?: ReturnType<typeof stripeSubscription>;
  existing?: object | null;
  event?: object | null;
  refunds?: { status: string }[];
}) {
  const site = {
    id: SITE_ID,
    status: options.siteStatus ?? 'ACTIVE',
    suspendedReason: options.suspendedReason ?? null,
  };
  const prisma = {
    stripeEvent: {
      findUnique: vi.fn().mockResolvedValue(
        options.event === undefined
          ? {
              id: 'evt_1',
              type: 'customer.subscription.updated',
              objectId: 'sub_1',
              processedAt: null,
            }
          : options.event,
      ),
      update: vi.fn().mockResolvedValue({}),
    },
    site: {
      findUnique: vi.fn().mockResolvedValue(site),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    subscription: {
      findUnique: vi.fn().mockResolvedValue(options.existing ?? null),
      upsert: vi.fn().mockResolvedValue({}),
      update: vi.fn().mockResolvedValue({}),
    },
    invoice: { upsert: vi.fn().mockResolvedValue({}) },
    domain: { findMany: vi.fn().mockResolvedValue([{ hostname: 'martin.weboria.fr' }]) },
    $queryRaw: vi.fn().mockResolvedValue([]),
    $transaction: vi.fn(),
  };
  // Transaction : même client (les appels sont visibles dans les assertions).
  prisma.$transaction.mockImplementation(async (fn: (tx: typeof prisma) => unknown) => fn(prisma));
  const stripe = {
    subscriptions: {
      retrieve: vi.fn().mockResolvedValue(options.subscription ?? stripeSubscription('active')),
      cancel: vi.fn().mockResolvedValue({}),
    },
    refunds: {
      create: vi.fn().mockResolvedValue({}),
      list: vi.fn().mockResolvedValue({ data: options.refunds ?? [] }),
    },
    invoices: {
      retrieve: vi.fn().mockResolvedValue({
        payments: { data: [{ status: 'paid', payment: { payment_intent: 'pi_2' } }] },
        id: 'in_1',
        customer: 'cus_1',
        status: 'open',
        currency: 'eur',
        total: 7080,
        total_excluding_tax: 5900,
        created: 1_790_000_000,
        status_transitions: {},
        parent: { subscription_details: { subscription: 'sub_1' } },
      }),
    },
    checkout: { sessions: { retrieve: vi.fn() } },
  };
  const redis = { del: vi.fn().mockResolvedValue(1) };
  const internalApi = { launchOnboarding: vi.fn().mockResolvedValue(undefined) };
  const sites = { add: vi.fn().mockResolvedValue({}) };
  const notifications = { add: vi.fn().mockResolvedValue({}) };
  const billing = {
    add: vi.fn().mockResolvedValue({}),
    getJobState: vi.fn().mockResolvedValue('unknown'),
  };
  const domains = { resumeRegistrations: vi.fn().mockResolvedValue(undefined) };
  const service = new StripeSyncService(
    prisma as unknown as PrismaService,
    stripe as unknown as Stripe,
    redis as never,
    internalApi as unknown as InternalApiClient,
    sites as never,
    notifications as never,
    billing as never,
    domains as unknown as DomainSyncService,
  );
  return { service, prisma, stripe, redis, internalApi, sites, notifications, domains, billing };
}

describe('StripeSyncService', () => {
  it('ne reprend pas un événement dont le job attend encore une nouvelle tentative', async () => {
    const { service, prisma, billing } = setup({});
    Object.assign(prisma.stripeEvent, {
      findMany: vi.fn().mockResolvedValue([
        { id: 'evt_attente', attempts: 1 },
        { id: 'evt_perdu', attempts: 2 },
      ]),
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
    });
    Object.assign(prisma.subscription, { findMany: vi.fn().mockResolvedValue([]) });
    billing.getJobState.mockImplementation(async (id: string) =>
      id.includes('evt_attente') ? 'delayed' : 'failed',
    );

    await service.sweep();

    expect(billing.add).toHaveBeenCalledOnce();
    expect(billing.add).toHaveBeenCalledWith(
      expect.anything(),
      { eventId: 'evt_perdu' },
      expect.objectContaining({ jobId: expect.stringMatching(/-retry-2$/), attempts: 1 }),
    );
  });

  it('écrit l’abonnement relu chez Stripe et marque l’événement traité', async () => {
    const { service, prisma } = setup({});
    await service.processEvent({ eventId: 'evt_1' });
    expect(prisma.subscription.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { siteId: SITE_ID },
        create: expect.objectContaining({
          plan: 'pro',
          status: 'ACTIVE',
          stripeSubscriptionId: 'sub_1',
        }),
      }),
    );
    expect(prisma.stripeEvent.update).toHaveBeenLastCalledWith({
      where: { id: 'evt_1' },
      data: { processedAt: expect.any(Date), error: null },
    });
  });

  it('ne retraite pas un événement déjà traité', async () => {
    const { service, stripe } = setup({
      event: {
        id: 'evt_1',
        type: 'customer.subscription.updated',
        objectId: 'sub_1',
        processedAt: new Date(),
      },
    });
    await service.processEvent({ eventId: 'evt_1' });
    expect(stripe.subscriptions.retrieve).not.toHaveBeenCalled();
  });

  it('met en ligne une inscription dès que l’abonnement est payé', async () => {
    const { service, internalApi } = setup({ siteStatus: 'ONBOARDING' });
    await service.processEvent({ eventId: 'evt_1' });
    expect(internalApi.launchOnboarding).toHaveBeenCalledWith(SITE_ID);
  });

  it('attend le paiement (3D Secure) avant la mise en ligne', async () => {
    const { service, internalApi } = setup({
      siteStatus: 'ONBOARDING',
      subscription: stripeSubscription('incomplete'),
    });
    await service.processEvent({ eventId: 'evt_1' });
    expect(internalApi.launchOnboarding).not.toHaveBeenCalled();
  });

  it('met le site en pause à la fin de l’abonnement, purge son cache et prévient', async () => {
    const { service, prisma, redis, sites, notifications } = setup({
      subscription: stripeSubscription('canceled'),
    });
    await service.processEvent({ eventId: 'evt_1' });
    expect(prisma.site.updateMany).toHaveBeenCalledWith({
      where: { id: SITE_ID, status: 'ACTIVE' },
      data: expect.objectContaining({ status: 'SUSPENDED', suspendedReason: 'CANCELED' }),
    });
    expect(redis.del).toHaveBeenCalledWith(
      expect.stringContaining(SITE_ID),
      expect.stringContaining('martin.weboria.fr'),
    );
    expect(sites.add).toHaveBeenCalledWith(
      SITE_JOBS.purgeCache,
      { siteId: SITE_ID },
      expect.anything(),
    );
    expect(notifications.add).toHaveBeenCalledWith(
      NOTIFICATION_JOBS.sitePaused,
      expect.objectContaining({ siteId: SITE_ID }),
      expect.objectContaining({ jobId: expect.stringContaining('sub_1') }),
    );
  });

  it('réactive un site mis en pause pour impayé quand le paiement passe', async () => {
    const { service, prisma } = setup({ siteStatus: 'SUSPENDED', suspendedReason: 'UNPAID' });
    await service.processEvent({ eventId: 'evt_1' });
    expect(prisma.site.updateMany).toHaveBeenCalledWith({
      where: { id: SITE_ID, status: 'SUSPENDED', suspendedReason: { not: null } },
      data: expect.objectContaining({ status: 'ACTIVE', suspendedReason: null }),
    });
  });

  it('refuse un événement dont la metadata désigne un autre site', async () => {
    const { service, prisma } = setup({
      subscription: stripeSubscription('active', { metadata: { weboria_site_id: 'autre-site' } }),
    });
    await service.processEvent({ eventId: 'evt_1' });
    expect(prisma.subscription.upsert).not.toHaveBeenCalled();
  });

  it('annule et rembourse un second abonnement payé pour un site qui en a déjà un', async () => {
    const { service, prisma, stripe } = setup({
      subscription: stripeSubscription('active', { id: 'sub_2', latest_invoice: 'in_2' }),
      existing: { stripeSubscriptionId: 'sub_1', status: 'ACTIVE', pastDueSince: null },
    });
    await service.processEvent({ eventId: 'evt_1' });
    expect(prisma.$queryRaw).toHaveBeenCalled();
    expect(stripe.subscriptions.cancel).toHaveBeenCalledWith('sub_2');
    expect(stripe.refunds.create).toHaveBeenCalledWith(
      { payment_intent: 'pi_2', reason: 'duplicate' },
      { idempotencyKey: 'refund-duplicate-sub_2-pi_2' },
    );
    expect(prisma.subscription.upsert).not.toHaveBeenCalled();
  });

  it('retente le remboursement au rejeu, même si l’abonnement en double est déjà résilié', async () => {
    const { service, stripe } = setup({
      subscription: stripeSubscription('canceled', { id: 'sub_2', latest_invoice: 'in_2' }),
      existing: { stripeSubscriptionId: 'sub_1', status: 'ACTIVE', pastDueSince: null },
    });
    await service.processEvent({ eventId: 'evt_1' });
    expect(stripe.subscriptions.cancel).not.toHaveBeenCalled();
    expect(stripe.refunds.create).toHaveBeenCalledWith(
      { payment_intent: 'pi_2', reason: 'duplicate' },
      { idempotencyKey: 'refund-duplicate-sub_2-pi_2' },
    );
  });

  it('ne rembourse pas deux fois un paiement déjà remboursé', async () => {
    const { service, stripe } = setup({
      subscription: stripeSubscription('canceled', { id: 'sub_2', latest_invoice: 'in_2' }),
      existing: { stripeSubscriptionId: 'sub_1', status: 'ACTIVE', pastDueSince: null },
      refunds: [{ status: 'succeeded' }],
    });
    await service.processEvent({ eventId: 'evt_1' });
    expect(stripe.refunds.create).not.toHaveBeenCalled();
  });

  it('remplace un abonnement impayé par le nouvel abonnement payé', async () => {
    const { service, prisma, stripe } = setup({
      siteStatus: 'SUSPENDED',
      suspendedReason: 'UNPAID',
      subscription: stripeSubscription('active', { id: 'sub_2' }),
      existing: { stripeSubscriptionId: 'sub_1', status: 'UNPAID', pastDueSince: new Date() },
    });
    await service.processEvent({ eventId: 'evt_1' });
    expect(prisma.subscription.upsert).toHaveBeenCalled();
    expect(stripe.subscriptions.cancel).toHaveBeenCalledWith('sub_1');
    expect(prisma.site.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'ACTIVE' }) }),
    );
  });

  it('ne réactive pas un site en pause pendant les relances (paiement pas encore passé)', async () => {
    const { service, prisma } = setup({
      siteStatus: 'SUSPENDED',
      suspendedReason: 'UNPAID',
      subscription: stripeSubscription('past_due'),
      existing: {
        stripeSubscriptionId: 'sub_1',
        status: 'PAST_DUE',
        pastDueSince: new Date(),
        plan: 'pro',
      },
    });
    await service.processEvent({ eventId: 'evt_1' });
    expect(prisma.site.updateMany).not.toHaveBeenCalled();
  });

  it('purge le rendu du site quand la formule change (multipage, pages par ville)', async () => {
    const { service, prisma, redis, sites } = setup({
      existing: {
        stripeSubscriptionId: 'sub_1',
        status: 'ACTIVE',
        pastDueSince: null,
        plan: 'essentiel',
      },
    });
    await service.processEvent({ eventId: 'evt_1' });
    expect(prisma.site.updateMany).toHaveBeenCalledWith({
      where: { id: SITE_ID },
      data: { cachePurgePendingSince: expect.any(Date) },
    });
    expect(redis.del).toHaveBeenCalled();
    expect(sites.add).toHaveBeenCalled();
  });

  it('ne purge rien quand ni la formule ni l’accès ne changent', async () => {
    const { service, redis } = setup({
      existing: {
        stripeSubscriptionId: 'sub_1',
        status: 'ACTIVE',
        pastDueSince: null,
        plan: 'pro',
      },
    });
    await service.processEvent({ eventId: 'evt_1' });
    expect(redis.del).not.toHaveBeenCalled();
  });

  it('distingue un impayé d’une résiliation volontaire', async () => {
    const { service, prisma } = setup({
      subscription: stripeSubscription('canceled', {
        cancellation_details: { reason: 'payment_failed' },
      }),
    });
    await service.processEvent({ eventId: 'evt_1' });
    expect(prisma.site.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ suspendedReason: 'UNPAID' }) }),
    );
  });

  it('enregistre la facture refusée, note l’impayé et prévient une seule fois', async () => {
    const { service, prisma, notifications } = setup({
      event: { id: 'evt_2', type: 'invoice.payment_failed', objectId: 'in_1', processedAt: null },
      subscription: stripeSubscription('past_due'),
      existing: {
        id: 'db_sub',
        stripeSubscriptionId: 'sub_1',
        status: 'ACTIVE',
        pastDueSince: null,
      },
    });
    await service.processEvent({ eventId: 'evt_2' });
    expect(prisma.invoice.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { stripeInvoiceId: 'in_1' },
        create: expect.objectContaining({
          siteId: SITE_ID,
          subscriptionId: 'db_sub',
          taxCents: 1180,
        }),
      }),
    );
    expect(prisma.subscription.update).toHaveBeenCalledWith({
      where: { id: 'db_sub' },
      data: { pastDueSince: expect.any(Date) },
    });
    expect(notifications.add).toHaveBeenCalledWith(
      NOTIFICATION_JOBS.paymentFailed,
      { siteId: SITE_ID, reference: 'in_1' },
      { jobId: 'payment-failed-in_1' },
    );
  });

  it('n’enregistre pas la facture d’un abonnement en double', async () => {
    const { service, prisma, stripe, domains } = setup({
      event: { id: 'evt_3', type: 'invoice.paid', objectId: 'in_1', processedAt: null },
      existing: {
        id: 'db_sub',
        stripeSubscriptionId: 'sub_0',
        status: 'ACTIVE',
        pastDueSince: null,
      },
    });
    await service.processEvent({ eventId: 'evt_3' });
    expect(prisma.invoice.upsert).not.toHaveBeenCalled();
    expect(domains.resumeRegistrations).not.toHaveBeenCalled();
    expect(stripe.subscriptions.retrieve).toHaveBeenCalledWith('sub_1', expect.anything());
  });
});
