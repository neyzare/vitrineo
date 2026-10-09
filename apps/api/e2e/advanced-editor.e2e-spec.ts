import {
  plumberModernContent,
  removeSection,
  SITE_CONTENT_VERSION,
  type SiteContent,
  siteContentSchema,
} from '@vitrio/site-schema';
import type { SiteEditorResponse } from '@vitrio/shared-types';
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

function content(name: string): SiteContent {
  return siteContentSchema.parse(
    plumberModernContent({
      business: {
        name,
        phone: '02 38 12 34 56',
        address: { street: '1 rue du Test', postalCode: '45000', city: 'Orléans' },
        hours: [],
        legal: { legalName: name, legalForm: 'EI', siret: '12345678900012', director: 'Test' },
      },
      cities: ['Orléans'],
    }),
  );
}

/** Même requête pour chaque formule : galerie retirée, puis zone remontée en premier. */
function restructured(base: SiteContent): SiteContent {
  const gallery = base.sections.find((s) => s.type === 'gallery');
  if (!gallery) throw new Error('pas de galerie');
  const without = removeSection(base, gallery.id);
  const area = without.sections.find((s) => s.type === 'area');
  if (!area) throw new Error('pas de zone');
  const rest = without.sections.filter((s) => s !== area);
  return { ...without, sections: [rest[0], area, ...rest.slice(1)] as SiteContent['sections'] };
}

const sectionWithout = (base: SiteContent, type: string): SiteContent => {
  const section = base.sections.find((s) => s.type === type);
  if (!section) throw new Error(`pas de ${type}`);
  return removeSection(base, section.id);
};

describe('Éditeur avancé, Premium (e2e)', () => {
  let e2e: E2eApp;

  beforeAll(async () => {
    e2e = await createE2eApp();
  });

  afterAll(async () => {
    await e2e.app.close();
  });

  /** Site publié (version 1) avec la formule donnée (sans abonnement : formule choisie). */
  async function seedSite(plan: 'pro' | 'premium'): Promise<{ siteId: string; cookie: string }> {
    const email = uniqueEmail(`avance-${plan}`);
    const user = await createUser(e2e.prisma, email, PASSWORD);
    const { id } = await createSite(e2e.prisma, user.id, `Avance ${plan}`);
    await setPlan(id, plan);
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

  const setPlan = (siteId: string, plan: 'pro' | 'premium') =>
    e2e.prisma.site.update({ where: { id: siteId }, data: { onboarding: { plan: { plan } } } });

  const editor = async (siteId: string, cookie: string) =>
    (await e2e.http().get(`/api/sites/${siteId}/content`).set('Cookie', cookie).expect(200))
      .body as SiteEditorResponse<SiteContent>;

  const save = (siteId: string, cookie: string, value: SiteContent, revision: number) =>
    e2e
      .http()
      .put(`/api/sites/${siteId}/content/draft`)
      .set('Cookie', cookie)
      .set('Origin', ORIGIN)
      .send({ content: value, primaryColor: '#0b3b33', style: 'MODERN', revision });

  it('Premium : réordonne et supprime des sections', async () => {
    const { siteId, cookie } = await seedSite('premium');
    const changed = restructured((await editor(siteId, cookie)).draft.content);
    await save(siteId, cookie, changed, 0).expect(200);
    const types = (await editor(siteId, cookie)).draft.content.sections.map((s) => s.type);
    expect(types).not.toContain('gallery');
    expect(types[1]).toBe('area');
  });

  it('Pro : la même requête est refusée, textes et masquage restent libres', async () => {
    const { siteId, cookie } = await seedSite('pro');
    const base = (await editor(siteId, cookie)).draft.content;
    const refused = await save(siteId, cookie, restructured(base), 0).expect(403);
    expect(refused.body).toMatchObject({ code: 'PLAN_REQUIRED', plan: 'premium' });

    const variant = structuredClone(base);
    for (const s of variant.sections) if (s.type === 'hero') s.variant = 'centered';
    await save(siteId, cookie, variant, 0).expect(403);

    const edited = structuredClone(base);
    for (const s of edited.sections) {
      if (s.type === 'hero') s.title = 'Un nouveau titre';
      if (s.type === 'gallery') s.enabled = false;
    }
    await save(siteId, cookie, edited, 0).expect(200);
  });

  it('garde-fous : mentions légales et contact (avec les prospects) jamais supprimés', async () => {
    const { siteId, cookie } = await seedSite('premium');
    const base = (await editor(siteId, cookie)).draft.content;
    await save(siteId, cookie, sectionWithout(base, 'legal'), 0).expect(400);
    await save(siteId, cookie, sectionWithout(base, 'contact'), 0).expect(400);
    await save(siteId, cookie, sectionWithout(base, 'hero'), 0).expect(400);
  });

  it('retour en Pro : la structure choisie en Premium est gardée, sans être modifiable', async () => {
    const { siteId, cookie } = await seedSite('premium');
    const changed = restructured((await editor(siteId, cookie)).draft.content);
    await save(siteId, cookie, changed, 0).expect(200);
    await setPlan(siteId, 'pro');

    const draft = (await editor(siteId, cookie)).draft;
    const edited = structuredClone(draft.content);
    for (const s of edited.sections) if (s.type === 'hero') s.title = 'Toujours modifiable';
    await save(siteId, cookie, edited, draft.revision).expect(200);
    await save(siteId, cookie, sectionWithout(edited, 'area'), draft.revision + 1).expect(403);

    const kept = (await editor(siteId, cookie)).draft.content.sections.map((s) => s.type);
    expect(kept).not.toContain('gallery');
    expect(kept[1]).toBe('area');
  });
});
