import {
  type CityPage,
  plumberModernContent,
  SITE_CONTENT_VERSION,
  type SiteContent,
  siteContentSchema,
} from '@weboria/site-schema';
import type { CityPagesGenerationResponse, SiteEditorResponse } from '@weboria/shared-types';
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

const AMBOISE: CityPage = {
  slug: 'amboise',
  city: 'Amboise',
  title: 'Plombier à Amboise',
  intro: 'Nous intervenons à Amboise pour vos fuites et vos installations.',
  seo: { title: 'Plombier à Amboise', description: 'Dépannage et installation à Amboise.' },
};

function content(name: string): SiteContent {
  return siteContentSchema.parse(
    plumberModernContent({
      business: {
        name,
        phone: '02 38 12 34 56',
        address: { street: '1 rue du Test', postalCode: '37000', city: 'Tours' },
        hours: [],
        legal: { legalName: name, legalForm: 'EI', siret: '12345678900012', director: 'Test' },
      },
      cities: ['Tours', 'Amboise'],
    }),
  );
}

describe('Pages par ville, Premium (e2e)', () => {
  let e2e: E2eApp;

  beforeAll(async () => {
    e2e = await createE2eApp();
  });

  afterAll(async () => {
    await e2e.app.close();
  });

  /** Site publié avec la formule donnée (sans abonnement : formule choisie). */
  async function seedSite(plan: 'pro' | 'premium'): Promise<{ siteId: string; cookie: string }> {
    const email = uniqueEmail(`villes-${plan}`);
    const user = await createUser(e2e.prisma, email, PASSWORD);
    const { id } = await createSite(e2e.prisma, user.id, `Villes ${plan}`);
    await e2e.prisma.site.update({ where: { id }, data: { onboarding: { plan: { plan } } } });
    const version = await e2e.prisma.siteContent.create({
      data: {
        siteId: id,
        version: 1,
        status: 'PUBLISHED',
        schemaVersion: SITE_CONTENT_VERSION,
        data: content(`Entreprise ${plan}`) as object,
        primaryColor: '#0b3b33',
        style: 'MODERN',
        publishedAt: new Date(),
      },
    });
    await e2e.prisma.site.update({ where: { id }, data: { publishedContentId: version.id } });
    return { siteId: id, cookie: await login(e2e, email, PASSWORD) };
  }

  const editor = async (siteId: string, cookie: string) =>
    (await e2e.http().get(`/api/sites/${siteId}/content`).set('Cookie', cookie).expect(200))
      .body as SiteEditorResponse<SiteContent>;

  const save = (siteId: string, cookie: string, value: SiteContent) =>
    e2e
      .http()
      .put(`/api/sites/${siteId}/content/draft`)
      .set('Cookie', cookie)
      .set('Origin', ORIGIN)
      .send({ content: value, primaryColor: '#0b3b33', style: 'MODERN', revision: 0 });

  const request = (siteId: string, cookie: string, cities: string[]) =>
    e2e
      .http()
      .post(`/api/sites/${siteId}/city-pages/generation`)
      .set('Cookie', cookie)
      .set('Origin', ORIGIN)
      .send({ cities });

  it('Premium : rédaction mise en file (une à la fois), pages enregistrées dans le brouillon', async () => {
    const { siteId, cookie } = await seedSite('premium');
    expect((await editor(siteId, cookie)).trade).toBe('plombier');

    const first = (await request(siteId, cookie, ['Amboise', 'amboise']).expect(201))
      .body as CityPagesGenerationResponse<CityPage>;
    expect(first).toMatchObject({ status: 'QUEUED', pages: null });
    const input = await e2e.prisma.cityPagesGeneration.findUniqueOrThrow({
      where: { id: first.id },
      select: { input: true, siteId: true },
    });
    // Villes dédoublonnées, aucune coordonnée envoyée à l'IA.
    expect(input).toMatchObject({ siteId, input: { cities: ['Amboise'], baseCity: 'Tours' } });
    expect(JSON.stringify(input.input)).not.toContain('02 38');

    // Double clic : la même rédaction, pas une seconde.
    const again = (await request(siteId, cookie, ['Blois']).expect(201))
      .body as CityPagesGenerationResponse;
    expect(again.id).toBe(first.id);
    await e2e
      .http()
      .get(`/api/sites/${siteId}/city-pages/generation/${first.id}`)
      .set('Cookie', cookie)
      .expect(200);

    const base = (await editor(siteId, cookie)).draft.content;
    await save(siteId, cookie, { ...base, cityPages: [AMBOISE] }).expect(200);
    expect((await editor(siteId, cookie)).draft.content.cityPages).toEqual([AMBOISE]);
  });

  it('Pro : rédaction et modification des pages refusées (403 PLAN_REQUIRED)', async () => {
    const { siteId, cookie } = await seedSite('pro');
    const refused = await request(siteId, cookie, ['Amboise']).expect(403);
    expect(refused.body).toMatchObject({ code: 'PLAN_REQUIRED', plan: 'premium' });
    const base = (await editor(siteId, cookie)).draft.content;
    await save(siteId, cookie, { ...base, cityPages: [AMBOISE] }).expect(403);
    // Le reste du contenu reste modifiable.
    await save(siteId, cookie, {
      ...base,
      seo: { ...base.seo, title: 'Nouveau titre' },
    }).expect(200);
  });

  it('refuse une ville sans adresse possible et l’accès au site d’un autre', async () => {
    const { siteId, cookie } = await seedSite('premium');
    await request(siteId, cookie, ['!!!']).expect(400);
    const other = await seedSite('premium');
    await request(other.siteId, cookie, ['Amboise']).expect(404);
  });
});
