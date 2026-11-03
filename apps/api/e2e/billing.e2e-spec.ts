import { createStripeClient } from '@weboria/server-stripe';
import {
  type BillingResponse,
  DEV_INTERNAL_API_TOKEN,
  INTERNAL_TOKEN_HEADER,
  type SiteLayoutResponse,
} from '@weboria/shared-types';
import {
  createE2eApp,
  createSite,
  createUser,
  type E2eApp,
  login,
  ORIGIN,
  uniqueEmail,
} from './support';

const PASSWORD = 'un-mot-de-passe';
const WEBHOOK_SECRET = 'whsec_e2e_secret';
/** Clé factice : les tests n'appellent jamais Stripe (seule la signature est vérifiée). */
const STRIPE_ENV = {
  STRIPE_SECRET_KEY: 'sk_test_e2e',
  STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
  // Avec Stripe, jamais de mise en ligne gratuite (refusée par la configuration).
  ONBOARDING_FREE_LAUNCH: 'false',
};
const stripe = createStripeClient('sk_test_e2e');

function signedEvent(id: string, type: string, objectId: string) {
  const payload = JSON.stringify({
    id,
    object: 'event',
    type,
    api_version: '2026-08-26.dahlia',
    created: Math.floor(Date.now() / 1000),
    data: { object: { id: objectId, object: 'subscription' } },
  });
  const signature = stripe.webhooks.generateTestHeaderString({ payload, secret: WEBHOOK_SECRET });
  return { payload, signature };
}

describe('Abonnements (e2e)', () => {
  let e2e: E2eApp;

  const send = (payload: string, signature: string) =>
    e2e
      .http()
      .post('/api/webhooks/stripe')
      .set('stripe-signature', signature)
      .set('content-type', 'application/json')
      .send(payload);

  async function owner(
    label: string,
    onboarding: object,
  ): Promise<{ siteId: string; cookie: string }> {
    const email = uniqueEmail(label);
    const user = await createUser(e2e.prisma, email, PASSWORD);
    const { id } = await createSite(e2e.prisma, user.id, `Site ${label}`);
    await e2e.prisma.site.update({ where: { id }, data: { onboarding } });
    return { siteId: id, cookie: await login(e2e, email, PASSWORD) };
  }

  beforeAll(async () => {
    e2e = await createE2eApp(STRIPE_ENV);
  });

  afterAll(async () => {
    await e2e.app.close();
  });

  it('refuse un webhook sans signature valide, sans rien enregistrer', async () => {
    const { payload } = signedEvent('evt_e2e_forged', 'customer.subscription.updated', 'sub_x');
    await send(payload, 't=1,v1=signature-inventee').expect(400);
    await send(payload, '').expect(400);
    expect(await e2e.prisma.stripeEvent.count({ where: { id: 'evt_e2e_forged' } })).toBe(0);
  });

  it('enregistre un événement signé une seule fois, même rejoué par Stripe', async () => {
    const id = `evt_e2e_${Date.now()}`;
    const { payload, signature } = signedEvent(id, 'customer.subscription.updated', 'sub_e2e');
    await send(payload, signature).expect(200);
    await send(payload, signature).expect(200);
    const events = await e2e.prisma.stripeEvent.findMany({ where: { id } });
    expect(events).toEqual([
      expect.objectContaining({ type: 'customer.subscription.updated', objectId: 'sub_e2e' }),
    ]);
  });

  it('acquitte sans l’enregistrer un événement qui ne nous concerne pas', async () => {
    const id = `evt_e2e_other_${Date.now()}`;
    const { payload, signature } = signedEvent(id, 'charge.refunded', 'ch_1');
    await send(payload, signature).expect(200);
    expect(await e2e.prisma.stripeEvent.count({ where: { id } })).toBe(0);
  });

  /** Abonnement actif du site (écrit d'ordinaire par le worker, depuis les webhooks). */
  const subscribe = (siteId: string, plan: 'essentiel' | 'pro') =>
    e2e.prisma.subscription.create({
      data: { siteId, plan, status: 'ACTIVE', stripeSubscriptionId: `sub_${plan}_${siteId}` },
    });

  it('réserve les prospects aux formules Pro et plus (403 PLAN_REQUIRED)', async () => {
    const essentiel = await owner('facturation-essentiel', {});
    await subscribe(essentiel.siteId, 'essentiel');
    const refused = await e2e
      .http()
      .get(`/api/sites/${essentiel.siteId}/leads`)
      .set('Cookie', essentiel.cookie)
      .expect(403);
    expect(refused.body).toMatchObject({ code: 'PLAN_REQUIRED', plan: 'pro' });
    const layout = (
      await e2e.http().get(`/api/sites/${essentiel.siteId}/layout`).set('Cookie', essentiel.cookie)
    ).body as SiteLayoutResponse;
    expect(layout.plan).toBe('essentiel');

    const pro = await owner('facturation-pro', {});
    await subscribe(pro.siteId, 'pro');
    await e2e.http().get(`/api/sites/${pro.siteId}/leads`).set('Cookie', pro.cookie).expect(200);
  });

  it('ne donne aucun droit à une formule choisie mais jamais payée', async () => {
    const { siteId, cookie } = await owner('facturation-non-paye', { plan: { plan: 'premium' } });
    await e2e.http().get(`/api/sites/${siteId}/leads`).set('Cookie', cookie).expect(403);
    const layout = (await e2e.http().get(`/api/sites/${siteId}/layout`).set('Cookie', cookie))
      .body as SiteLayoutResponse;
    expect(layout.plan).toBeNull();
  });

  it('protège la mise en ligne interne (jeton) et exige un abonnement payé', async () => {
    const { siteId } = await owner('facturation-interne', {});
    await e2e.prisma.site.update({ where: { id: siteId }, data: { status: 'ONBOARDING' } });
    const launch = () => e2e.http().post(`/api/internal/onboarding/${siteId}/launch`);
    await launch().expect(401);
    await launch().set(INTERNAL_TOKEN_HEADER, 'faux-jeton-'.repeat(4)).expect(401);
    const refused = await launch().set(INTERNAL_TOKEN_HEADER, DEV_INTERNAL_API_TOKEN).expect(409);
    expect(refused.body.code).toBe('PAYMENT_REQUIRED');
  });

  it('refuse le paiement d’une inscription incomplète, sans appeler Stripe', async () => {
    const { siteId, cookie } = await owner('facturation-incomplet', {
      trade: { trade: 'plombier' },
    });
    await e2e.prisma.site.update({ where: { id: siteId }, data: { status: 'ONBOARDING' } });
    const refused = await e2e
      .http()
      .post(`/api/sites/${siteId}/onboarding/checkout`)
      .set('Cookie', cookie)
      .set('Origin', ORIGIN)
      .expect(400);
    expect(refused.body.issues).toBeDefined();
    expect(await e2e.prisma.domain.count({ where: { siteId } })).toBe(0);
  });

  it('retire les droits d’un abonnement résilié et signale l’impayé', async () => {
    const { siteId, cookie } = await owner('facturation-impaye', {});
    await e2e.prisma.subscription.create({
      data: {
        siteId,
        plan: 'pro',
        status: 'PAST_DUE',
        stripeSubscriptionId: `sub_e2e_${Date.now()}`,
        pastDueSince: new Date(),
      },
    });
    // Pendant les relances de Stripe : droits conservés, bandeau d'impayé.
    await e2e.http().get(`/api/sites/${siteId}/leads`).set('Cookie', cookie).expect(200);
    const layout = (await e2e.http().get(`/api/sites/${siteId}/layout`).set('Cookie', cookie))
      .body as SiteLayoutResponse;
    expect(layout.billingAlert).toMatchObject({ kind: 'past_due' });

    await e2e.prisma.subscription.update({ where: { siteId }, data: { status: 'CANCELED' } });
    await e2e.http().get(`/api/sites/${siteId}/leads`).set('Cookie', cookie).expect(403);
    const billing = (await e2e.http().get(`/api/sites/${siteId}/billing`).set('Cookie', cookie))
      .body as BillingResponse;
    expect(billing).toMatchObject({
      enabled: true,
      plan: null,
      subscription: { status: 'CANCELED' },
    });
  });

  it('ne met pas en ligne une inscription sans abonnement payé', async () => {
    const { siteId, cookie } = await owner('facturation-onboarding', {});
    await e2e.prisma.site.update({ where: { id: siteId }, data: { status: 'ONBOARDING' } });
    const refused = await e2e
      .http()
      .post(`/api/sites/${siteId}/onboarding/launch`)
      .set('Cookie', cookie)
      .set('Origin', ORIGIN)
      .expect(409);
    expect(refused.body.code).toBe('PAYMENT_REQUIRED');
  });
});
