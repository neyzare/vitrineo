import type { AdminInvoice, AdminOverviewResponse, AdminSubscriber } from '@vitrio/shared-types';
import { totpCode, totpStep } from '../src/admin/totp';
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
const TOTP_SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

describe('Administration (e2e)', () => {
  let e2e: E2eApp;
  const adminEmail = uniqueEmail('admin');
  const unverifiedEmail = uniqueEmail('admin-non-verifie');
  let admin: string;
  let siteId: string;

  beforeAll(async () => {
    e2e = await createE2eApp({
      ADMIN_EMAILS: ` ${adminEmail.toUpperCase()}, ${unverifiedEmail}`,
      ADMIN_TOTP_SECRET: TOTP_SECRET,
    });
    await createUser(e2e.prisma, adminEmail, PASSWORD);
    admin = await login(e2e, adminEmail, PASSWORD);
    await unlock(admin, totpCode(TOTP_SECRET, totpStep())).expect(204);
    const owner = await createUser(e2e.prisma, uniqueEmail('abonne'), PASSWORD);
    siteId = (await createSite(e2e.prisma, owner.id, 'Site abonné admin')).id;
    const subscription = await e2e.prisma.subscription.create({
      data: { siteId, plan: 'pro', interval: 'YEAR', status: 'ACTIVE' },
    });
    await e2e.prisma.invoice.create({
      data: {
        siteId,
        subscriptionId: subscription.id,
        stripeInvoiceId: `in_admin_${Date.now()}`,
        status: 'PAID',
        amountExclTaxCents: 59000,
        taxCents: 11800,
        amountInclTaxCents: 70800,
        issuedAt: new Date(),
        paidAt: new Date(),
      },
    });
  });

  const unlock = (cookie: string, code: string) =>
    e2e.http().post('/api/admin/unlock').set('Origin', ORIGIN).set('Cookie', cookie).send({ code });

  it('exige le second facteur par session, refuse un code faux ou rejoué, limite les essais', async () => {
    const cookie = await login(e2e, adminEmail, PASSWORD);
    const locked = await e2e.http().get('/api/admin/overview').set('Cookie', cookie).expect(403);
    expect(locked.body.code).toBe('ADMIN_OTP_REQUIRED');
    // Code suivant (décalage d'horloge toléré) : celui du pas courant a servi à `beforeAll`.
    const code = totpCode(TOTP_SECRET, totpStep() + 1);
    await unlock(cookie, code).expect(204);
    await e2e.http().get('/api/admin/overview').set('Cookie', cookie).expect(200);

    const other = await login(e2e, adminEmail, PASSWORD);
    for (let i = 0; i < 5; i++) await unlock(other, code).expect(403);
    await unlock(other, '000000').expect(429);
    await e2e.http().get('/api/admin/overview').set('Cookie', other).expect(403);
  });

  it('ne révèle pas le déverrouillage aux autres comptes', async () => {
    const email = uniqueEmail('client');
    await createUser(e2e.prisma, email, PASSWORD);
    await unlock(await login(e2e, email, PASSWORD), '000000').expect(404);
  });

  afterAll(async () => {
    await e2e.app.close();
  });

  it('refuse (404) tout compte hors de ADMIN_EMAILS, et les visiteurs sans session (401)', async () => {
    const email = uniqueEmail('client');
    await createUser(e2e.prisma, email, PASSWORD);
    const cookie = await login(e2e, email, PASSWORD);
    for (const path of ['overview', 'subscribers', 'invoices', 'promo-codes']) {
      await e2e.http().get(`/api/admin/${path}`).set('Cookie', cookie).expect(404);
      await e2e.http().get(`/api/admin/${path}`).expect(401);
    }
  });

  it('refuse un compte de la liste dont l’e-mail n’est pas vérifié', async () => {
    const user = await createUser(e2e.prisma, unverifiedEmail, PASSWORD);
    await e2e.prisma.user.update({ where: { id: user.id }, data: { emailVerifiedAt: null } });
    const cookie = await login(e2e, unverifiedEmail, PASSWORD);
    await e2e.http().get('/api/admin/overview').set('Cookie', cookie).expect(404);
  });

  it('donne les chiffres de l’activité à l’administrateur', async () => {
    const { body } = await e2e.http().get('/api/admin/overview').set('Cookie', admin).expect(200);
    const overview = body as AdminOverviewResponse;
    // Base partagée entre les fichiers de test : au moins notre abonnement Pro annuel.
    expect(overview.subscribers).toBeGreaterThanOrEqual(1);
    expect(overview.byPlan.pro).toBeGreaterThanOrEqual(1);
    expect(overview.byInterval.YEAR).toBeGreaterThanOrEqual(1);
    expect(overview.mrrCents).toBeGreaterThanOrEqual(4917);
    expect(overview.revenueByMonth).toHaveLength(12);
    expect(overview.revenueByMonth[11]?.amountExclTaxCents).toBeGreaterThanOrEqual(59000);
  });

  it('liste les abonnés avec leur formule et leur propriétaire', async () => {
    const { body } = await e2e
      .http()
      .get('/api/admin/subscribers')
      .set('Cookie', admin)
      .expect(200);
    const row = (body as AdminSubscriber[]).find((item) => item.siteId === siteId);
    expect(row).toMatchObject({
      plan: 'pro',
      interval: 'YEAR',
      status: 'ACTIVE',
      ownerName: 'Test E2E',
    });
  });

  it('liste les factures, toutes ou celles d’un seul client', async () => {
    const all = await e2e.http().get('/api/admin/invoices').set('Cookie', admin).expect(200);
    expect((all.body as AdminInvoice[]).some((invoice) => invoice.siteId === siteId)).toBe(true);
    const one = await e2e
      .http()
      .get(`/api/admin/invoices?siteId=${siteId}`)
      .set('Cookie', admin)
      .expect(200);
    expect(one.body).toEqual([
      expect.objectContaining({ siteId, siteName: 'Site abonné admin', amountExclTaxCents: 59000 }),
    ]);
    await e2e.http().get('/api/admin/invoices?siteId=pas-un-uuid').set('Cookie', admin).expect(400);
  });

  it('facture ponctuelle : refusée aux non-admins, 409 sans Stripe', async () => {
    const body = { description: 'Page supplémentaire', amountExclTaxCents: 15000, send: false };
    const post = () =>
      e2e.http().post(`/api/admin/sites/${siteId}/invoices`).set('Origin', ORIGIN).send(body);
    await post().expect(401);
    await post().set('Cookie', admin).expect(409);
  });

  it('sans Stripe, les codes promo répondent 409 au lieu de planter', async () => {
    await e2e.http().get('/api/admin/promo-codes').set('Cookie', admin).expect(409);
  });
});
