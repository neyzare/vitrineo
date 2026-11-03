import type { ConfigService } from '@nestjs/config';
import type { PrismaService } from '@weboria/server-prisma';
import type { StripeCatalog, Stripe } from '@weboria/server-stripe';
import type { ApiEnv } from '../config/env';
import { billingAlert, BillingService } from './billing.service';
import type { StripeContext } from './stripe.module';

const SITE_ID = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';

function setup(
  options: {
    subscription?: object | null;
    customerId?: string | null;
    siteStatus?: string;
    stripeSubscriptions?: { status: string }[];
    openSessions?: { id: string; url?: string; metadata?: Record<string, string> }[];
  } = {},
) {
  const prisma = {
    subscription: { findUnique: vi.fn().mockResolvedValue(options.subscription ?? null) },
    site: {
      findUniqueOrThrow: vi.fn().mockResolvedValue({
        status: options.siteStatus ?? 'ACTIVE',
        name: 'Plomberie Martin',
        stripeCustomerId: options.customerId === undefined ? 'cus_1' : options.customerId,
        subscription: { stripeSubscriptionId: 'sub_1', status: 'ACTIVE' },
      }),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
  };
  const client = {
    customers: { create: vi.fn().mockResolvedValue({ id: 'cus_new' }) },
    checkout: {
      sessions: {
        create: vi.fn().mockResolvedValue({ url: 'https://checkout' }),
        list: vi.fn().mockResolvedValue({ data: options.openSessions ?? [{ id: 'cs_old' }] }),
        expire: vi.fn().mockResolvedValue({}),
      },
    },
    billingPortal: { sessions: { create: vi.fn().mockResolvedValue({ url: 'https://portal' }) } },
    subscriptions: {
      list: vi.fn().mockResolvedValue({ data: options.stripeSubscriptions ?? [] }),
      retrieve: vi.fn().mockResolvedValue({
        id: 'sub_1',
        items: { data: [{ id: 'si_1', price: { id: 'price_pro_MONTH' } }] },
      }),
    },
  };
  const catalog = {
    priceId: vi.fn(async (plan: string, interval: string) => `price_${plan}_${interval}`),
    taxRateId: vi.fn().mockResolvedValue('txr_20'),
    portalConfigurationId: vi.fn().mockResolvedValue('bpc_1'),
  };
  const stripe = {
    client: client as unknown as Stripe,
    catalog: catalog as unknown as StripeCatalog,
    webhookSecret: 'whsec',
  } satisfies StripeContext;
  const config = { get: () => 'http://localhost:4200' } as unknown as ConfigService<ApiEnv, true>;
  const service = new BillingService(prisma as unknown as PrismaService, stripe, config);
  return { service, prisma, client };
}

describe('BillingService', () => {
  it('ouvre un Checkout d’abonnement HT avec TVA, rattaché au site', async () => {
    const { service, client } = setup();
    await expect(
      service.checkout(
        SITE_ID,
        'julien@example.test',
        { plan: 'pro', interval: 'YEAR' },
        'onboarding',
      ),
    ).resolves.toEqual({ url: 'https://checkout' });
    const [params, options] = client.checkout.sessions.create.mock.calls[0] ?? [];
    expect(params).toMatchObject({
      mode: 'subscription',
      customer: 'cus_1',
      client_reference_id: SITE_ID,
      line_items: [{ price: 'price_pro_YEAR', quantity: 1 }],
      subscription_data: { default_tax_rates: ['txr_20'], metadata: { weboria_site_id: SITE_ID } },
      billing_address_collection: 'required',
      success_url: `http://localhost:4200/inscription/paiement?site=${SITE_ID}&session_id={CHECKOUT_SESSION_ID}`,
    });
    expect(options.idempotencyKey).toMatch(/^checkout-.+-onboarding-pro-YEAR-/);
    // La page de paiement précédente ne peut plus aboutir à un second abonnement.
    expect(client.checkout.sessions.expire).toHaveBeenCalledWith('cs_old');
  });

  it('double clic : reprend la page de paiement déjà ouverte pour la même demande', async () => {
    const { service, client } = setup({
      openSessions: [
        {
          id: 'cs_same',
          url: 'https://checkout/same',
          metadata: { weboria_offer: 'onboarding:pro:YEAR' },
        },
      ],
    });
    await expect(
      service.checkout(SITE_ID, 'a@b.fr', { plan: 'pro', interval: 'YEAR' }, 'onboarding'),
    ).resolves.toEqual({ url: 'https://checkout/same' });
    expect(client.checkout.sessions.expire).not.toHaveBeenCalled();
    expect(client.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it('autre formule : expire la page ouverte et en crée une nouvelle', async () => {
    const { service, client } = setup({
      openSessions: [
        {
          id: 'cs_pro',
          url: 'https://checkout/pro',
          metadata: { weboria_offer: 'onboarding:pro:YEAR' },
        },
      ],
    });
    await service.checkout(SITE_ID, 'a@b.fr', { plan: 'premium', interval: 'YEAR' }, 'onboarding');
    expect(client.checkout.sessions.expire).toHaveBeenCalledWith('cs_pro');
    expect(client.checkout.sessions.create.mock.calls[0]?.[0]).toMatchObject({
      metadata: { weboria_offer: 'onboarding:premium:YEAR' },
    });
  });

  it('refuse le Checkout si Stripe a déjà un abonnement en cours (base pas encore à jour)', async () => {
    const { service, client } = setup({ stripeSubscriptions: [{ status: 'active' }] });
    await expect(
      service.checkout(SITE_ID, 'a@b.fr', { plan: 'pro', interval: 'MONTH' }, 'subscribe'),
    ).rejects.toMatchObject({ response: { code: 'ALREADY_SUBSCRIBED' } });
    expect(client.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it('renvoie un site en inscription vers le paiement de l’inscription', async () => {
    const { service } = setup({ siteStatus: 'ONBOARDING' });
    await expect(
      service.checkout(SITE_ID, 'a@b.fr', { plan: 'pro', interval: 'MONTH' }, 'subscribe'),
    ).rejects.toThrow(/Terminez votre inscription/);
  });

  it('refuse un second abonnement pour le même site', async () => {
    const { service, client } = setup({ subscription: { status: 'ACTIVE' } });
    await expect(
      service.checkout(SITE_ID, 'a@b.fr', { plan: 'pro', interval: 'MONTH' }, 'subscribe'),
    ).rejects.toMatchObject({ response: { code: 'ALREADY_SUBSCRIBED' } });
    expect(client.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it('crée le client Stripe une seule fois (clé d’idempotence, écriture conditionnelle)', async () => {
    const { service, client, prisma } = setup({ customerId: null });
    await service.checkout(SITE_ID, 'a@b.fr', { plan: 'pro', interval: 'MONTH' }, 'subscribe');
    expect(client.customers.create.mock.calls[0]?.[1]).toEqual({
      idempotencyKey: `customer-${SITE_ID}`,
    });
    expect(prisma.site.updateMany).toHaveBeenCalledWith({
      where: { id: SITE_ID, stripeCustomerId: null },
      data: { stripeCustomerId: 'cus_new' },
    });
  });

  it('ouvre le portail directement sur le changement de formule', async () => {
    const { service, client } = setup();
    await service.portal(SITE_ID, { flow: 'change_plan', plan: 'premium', interval: 'MONTH' });
    expect(client.billingPortal.sessions.create.mock.calls[0]?.[0]).toMatchObject({
      customer: 'cus_1',
      configuration: 'bpc_1',
      flow_data: {
        type: 'subscription_update_confirm',
        subscription_update_confirm: {
          subscription: 'sub_1',
          items: [{ id: 'si_1', price: 'price_premium_MONTH', quantity: 1 }],
        },
      },
    });
  });

  it('refuse un changement vers la formule déjà en cours', async () => {
    const { service } = setup();
    await expect(
      service.portal(SITE_ID, { flow: 'change_plan', plan: 'pro', interval: 'MONTH' }),
    ).rejects.toThrow(/déjà votre formule/);
  });

  it('refuse le portail sans client Stripe', async () => {
    const { service } = setup({ customerId: null });
    await expect(service.portal(SITE_ID, { flow: 'cancel' })).rejects.toMatchObject({
      response: { code: 'NO_SUBSCRIPTION' },
    });
  });
});

describe('billingAlert', () => {
  it('signale pause, impayé (avec fin de grâce) et résiliation', () => {
    expect(billingAlert('SUSPENDED', null)).toEqual({ kind: 'suspended', until: null });
    const since = new Date('2026-09-01T00:00:00Z');
    expect(
      billingAlert('ACTIVE', {
        status: 'PAST_DUE',
        pastDueSince: since,
        cancelAtPeriodEnd: false,
        currentPeriodEnd: null,
      }),
    ).toEqual({ kind: 'past_due', until: '2026-09-08T00:00:00.000Z' });
    expect(
      billingAlert('ACTIVE', {
        status: 'ACTIVE',
        pastDueSince: null,
        cancelAtPeriodEnd: true,
        currentPeriodEnd: since,
      }),
    ).toMatchObject({ kind: 'canceling' });
    expect(billingAlert('ACTIVE', null)).toBeNull();
  });
});
