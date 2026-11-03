import { plumberModernContent, SITE_CONTENT_VERSION } from '@weboria/site-schema';
import {
  createE2eApp,
  createSite,
  createUser,
  type E2eApp,
  login,
  ORIGIN,
  uniqueEmail,
} from './support';

/** Coupe-circuit de coût des pages par ville : plafond quotidien tous sites confondus. */
describe('Pages par ville, plafond global (e2e)', () => {
  let e2e: E2eApp;

  beforeAll(async () => {
    // Fichier dédié : la configuration n'est lue qu'au premier démarrage de l'application.
    e2e = await createE2eApp({ CITY_PAGES_DAILY_LIMIT: '1' });
  });

  afterAll(async () => {
    await e2e.app.close();
  });

  it('refuse une rédaction quand le plafond du jour est atteint', async () => {
    const email = uniqueEmail('villes-plafond');
    const user = await createUser(e2e.prisma, email, 'un-mot-de-passe');
    const { id: siteId } = await createSite(e2e.prisma, user.id, 'Villes plafond');
    await e2e.prisma.site.update({
      where: { id: siteId },
      data: { onboarding: { plan: { plan: 'premium' } } },
    });
    const content = plumberModernContent({
      business: {
        name: 'Test',
        phone: '02 38 12 34 56',
        address: { street: '1 rue', postalCode: '37000', city: 'Tours' },
        hours: [],
        legal: { legalName: 'Test', legalForm: 'EI', siret: '12345678900012', director: 'Test' },
      },
      cities: ['Tours'],
    });
    const version = await e2e.prisma.siteContent.create({
      data: {
        siteId,
        version: 1,
        status: 'PUBLISHED',
        schemaVersion: SITE_CONTENT_VERSION,
        data: content as object,
        primaryColor: '#0b3b33',
        style: 'MODERN',
        publishedAt: new Date(),
      },
    });
    await e2e.prisma.site.update({
      where: { id: siteId },
      data: { publishedContentId: version.id },
    });
    // Une rédaction déjà facturée aujourd'hui (un autre site) : plafond de 1 atteint.
    await e2e.prisma.cityPagesGeneration.create({
      data: { siteId, status: 'SUCCEEDED', attempts: 1, input: {} },
    });
    const cookie = await login(e2e, email, 'un-mot-de-passe');
    const refused = await e2e
      .http()
      .post(`/api/sites/${siteId}/city-pages/generation`)
      .set('Cookie', cookie)
      .set('Origin', ORIGIN)
      .send({ cities: ['Blois'] })
      .expect(409);
    expect(refused.body.message).toContain('très demandée');
  });
});
