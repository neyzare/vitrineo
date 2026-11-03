import type { AdviceListResponse, ReportsResponse, ReviewsResponse } from '@weboria/shared-types';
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

describe('Conseils IA, rapports et avis (e2e)', () => {
  let e2e: E2eApp;

  async function owner(label: string, plan = 'pro'): Promise<{ siteId: string; cookie: string }> {
    const email = uniqueEmail(label);
    const user = await createUser(e2e.prisma, email, PASSWORD);
    const { id } = await createSite(e2e.prisma, user.id, `Site ${label}`);
    await e2e.prisma.site.update({ where: { id }, data: { onboarding: { plan: { plan } } } });
    return { siteId: id, cookie: await login(e2e, email, PASSWORD) };
  }

  async function seedAdvice(siteId: string) {
    const report = await e2e.prisma.monthlyReport.create({
      data: {
        siteId,
        month: new Date('2026-09-01T00:00:00Z'),
        headline: 'Votre meilleur mois',
        summary: '14 demandes en septembre.',
        highlights: ['La page Chauffe-eau attire des visites.'],
        metrics: { leads: 14, visits: 1284 },
      },
    });
    const advice = await e2e.prisma.advice.create({
      data: {
        siteId,
        reportId: report.id,
        key: 'add-emergency-section',
        title: 'Ajoutez une section Urgences',
        body: '31 visiteurs ont cherché un dépannage urgent.',
        expectedEffect: 'Plus d’appels',
        impact: 'HIGH',
        action: { type: 'ADD_SECTION', section: 'emergency' },
      },
    });
    const review = await e2e.prisma.review.create({
      data: {
        siteId,
        externalId: `review-${siteId}`,
        authorName: 'Sophie L.',
        rating: 5,
        comment: 'Très bien.',
        publishedAt: new Date(),
      },
    });
    return { report, advice, review };
  }

  beforeAll(async () => {
    e2e = await createE2eApp();
  });

  afterAll(async () => {
    await e2e.app.close();
  });

  it('liste les conseils, change leur statut et donne les rapports', async () => {
    const { siteId, cookie } = await owner('conseils-pro');
    const { advice, report } = await seedAdvice(siteId);

    const list = (await e2e.http().get(`/api/sites/${siteId}/advices`).set('Cookie', cookie))
      .body as AdviceListResponse;
    expect(list.counts).toEqual({ TODO: 1, APPLIED: 0, IGNORED: 0 });
    expect(list.advices[0]).toMatchObject({
      id: advice.id,
      action: { type: 'ADD_SECTION', section: 'emergency' },
    });

    const updated = await e2e
      .http()
      .patch(`/api/sites/${siteId}/advices/${advice.id}`)
      .set('Cookie', cookie)
      .set('Origin', ORIGIN)
      .send({ status: 'IGNORED' })
      .expect(200);
    expect(updated.body).toMatchObject({ status: 'IGNORED', resolvedAt: expect.any(String) });

    const reports = (await e2e.http().get(`/api/sites/${siteId}/reports`).set('Cookie', cookie))
      .body as ReportsResponse;
    expect(reports.reports).toEqual([
      expect.objectContaining({ id: report.id, month: '2026-09-01', leads: 14, adviceCount: 1 }),
    ]);
    const detail = await e2e
      .http()
      .get(`/api/sites/${siteId}/reports/${report.id}`)
      .set('Cookie', cookie)
      .expect(200);
    expect(detail.body).toMatchObject({
      highlights: ['La page Chauffe-eau attire des visites.'],
      metrics: { leads: 14, visits: 1284 },
      advices: [expect.objectContaining({ id: advice.id })],
    });
  });

  it('isole les conseils, rapports et avis de chaque site', async () => {
    const martin = await owner('conseils-martin');
    const other = await owner('conseils-autre');
    const { advice, report, review } = await seedAdvice(martin.siteId);
    await e2e
      .http()
      .patch(`/api/sites/${other.siteId}/advices/${advice.id}`)
      .set('Cookie', other.cookie)
      .set('Origin', ORIGIN)
      .send({ status: 'APPLIED' })
      .expect(404);
    await e2e
      .http()
      .get(`/api/sites/${other.siteId}/reports/${report.id}`)
      .set('Cookie', other.cookie)
      .expect(404);
    await e2e
      .http()
      .post(`/api/sites/${other.siteId}/reviews/${review.id}/draft`)
      .set('Cookie', other.cookie)
      .set('Origin', ORIGIN)
      .expect(404);
    expect((await e2e.prisma.advice.findUniqueOrThrow({ where: { id: advice.id } })).status).toBe(
      'TODO',
    );
  });

  it('donne les avis sans réponse et accepte une demande de brouillon', async () => {
    const { siteId, cookie } = await owner('conseils-avis');
    const { review } = await seedAdvice(siteId);
    const reviews = (await e2e.http().get(`/api/sites/${siteId}/reviews`).set('Cookie', cookie))
      .body as ReviewsResponse;
    expect(reviews.reviews).toEqual([
      expect.objectContaining({ id: review.id, rating: 5, replyDraft: null }),
    ]);
    await e2e
      .http()
      .post(`/api/sites/${siteId}/reviews/${review.id}/draft`)
      .set('Cookie', cookie)
      .set('Origin', ORIGIN)
      .expect(202);
  });

  it('réserve les conseils aux formules Pro et plus', async () => {
    const { siteId, cookie } = await owner('conseils-essentiel', 'essentiel');
    const refused = await e2e
      .http()
      .get(`/api/sites/${siteId}/advices`)
      .set('Cookie', cookie)
      .expect(403);
    expect(refused.body).toMatchObject({ code: 'PLAN_REQUIRED', plan: 'pro' });
    await e2e.http().get(`/api/sites/${siteId}/reports`).set('Cookie', cookie).expect(403);
  });
});
