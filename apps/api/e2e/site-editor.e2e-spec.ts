import type Redis from 'ioredis';
import { REDIS } from '../src/common/redis.module';
import {
  plumberModernContent,
  SITE_CONTENT_VERSION,
  type SiteContent,
  siteContentSchema,
} from '@weboria/site-schema';
import {
  DEV_INTERNAL_API_TOKEN,
  INTERNAL_TOKEN_HEADER,
  type MediaUploadResponse,
  type PreviewLinkResponse,
  type SiteEditorResponse,
  type SiteRenderResponse,
  SITE_VERSIONS_KEPT,
  type SiteVersionsResponse,
} from '@weboria/shared-types';
import {
  createE2eApp,
  createSite,
  createUser,
  E2E_S3,
  type E2eApp,
  e2eStorage,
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

describe('Éditeur « Mon site » (e2e)', () => {
  let e2e: E2eApp;
  let siteA: string;
  let siteB: string;
  let hostA: string;
  let ownerA: string;
  let ownerB: string;

  /** Site actif, publié (version 1), avec un domaine actif. */
  async function seedSite(
    label: string,
  ): Promise<{ siteId: string; cookie: string; host: string }> {
    const email = uniqueEmail(label);
    const user = await createUser(e2e.prisma, email, PASSWORD);
    const { id } = await createSite(e2e.prisma, user.id, `Site ${label}`);
    const host = `${label}-${Date.now()}.fr`;
    await e2e.prisma.domain.create({
      data: { siteId: id, hostname: host, type: 'CUSTOM', status: 'ACTIVE', isPrimary: true },
    });
    const version = await e2e.prisma.siteContent.create({
      data: {
        siteId: id,
        version: 1,
        status: 'PUBLISHED',
        schemaVersion: SITE_CONTENT_VERSION,
        data: content(`Entreprise ${label}`) as object,
        primaryColor: '#0b3b33',
        style: 'MODERN',
        publishedAt: new Date(),
      },
    });
    await e2e.prisma.site.update({ where: { id }, data: { publishedContentId: version.id } });
    return { siteId: id, cookie: await login(e2e, email, PASSWORD), host };
  }

  const editor = (siteId: string, cookie: string) =>
    e2e.http().get(`/api/sites/${siteId}/content`).set('Cookie', cookie);

  const save = (siteId: string, cookie: string, body: object) =>
    e2e
      .http()
      .put(`/api/sites/${siteId}/content/draft`)
      .set('Cookie', cookie)
      .set('Origin', ORIGIN)
      .send(body);

  const post = (path: string, cookie: string, body: object = {}) =>
    e2e.http().post(path).set('Cookie', cookie).set('Origin', ORIGIN).send(body);

  const byHost = (host: string) =>
    e2e
      .http()
      .get('/api/internal/sites/by-host')
      .query({ host })
      .set(INTERNAL_TOKEN_HEADER, DEV_INTERNAL_API_TOKEN);

  beforeAll(async () => {
    e2e = await createE2eApp();
    const a = await seedSite('editeur-a');
    const b = await seedSite('editeur-b');
    [siteA, ownerA, hostA] = [a.siteId, a.cookie, a.host];
    [siteB, ownerB] = [b.siteId, b.cookie];
  });

  afterAll(async () => {
    await e2e.app.close();
  });

  it('ouvre l’éditeur sur la version en ligne quand il n’y a pas de brouillon', async () => {
    const response = await editor(siteA, ownerA).expect(200);
    const body = response.body as SiteEditorResponse<SiteContent>;
    expect(body.draft.revision).toBe(0);
    expect(body.published?.version).toBe(1);
    expect(body.draft.content.business.name).toBe('Entreprise editeur-a');
    expect(body.status).toMatchObject({ online: true, sslActive: true, primaryHost: hostA });
    expect(body.uploadsEnabled).toBe(false);
  });

  it('isole les sites : un utilisateur ne lit ni ne modifie le site d’un autre (404)', async () => {
    const draft = { content: content('Pirate'), primaryColor: '#0b3b33', style: 'MODERN' };
    await editor(siteB, ownerA).expect(404);
    await save(siteB, ownerA, { ...draft, revision: 0 }).expect(404);
    await post(`/api/sites/${siteB}/content/publish`, ownerA, { revision: 1 }).expect(404);
    await e2e.http().get(`/api/sites/${siteB}/content/versions`).set('Cookie', ownerA).expect(404);
    await post(`/api/sites/${siteB}/content/versions/1/restore`, ownerA).expect(404);
    await post(`/api/sites/${siteB}/content/preview`, ownerA).expect(404);
    await post(`/api/sites/${siteB}/media`, ownerA, { contentType: 'image/png', size: 10 }).expect(
      404,
    );
    const b = (await editor(siteB, ownerB).expect(200)).body as SiteEditorResponse<SiteContent>;
    expect(b.draft.content.business.name).toBe('Entreprise editeur-b');
    expect(b.draft.revision).toBe(0);
  });

  it('enregistre le brouillon avec un verrou par révision, et refuse un contenu invalide', async () => {
    const draft = content('Entreprise editeur-a');
    const hero = draft.sections.find((section) => section.type === 'hero');
    if (hero?.type === 'hero') hero.title = 'Titre du brouillon';
    const body = { content: draft, primaryColor: '#1D4ED8', style: 'MODERN' };

    const first = await save(siteA, ownerA, { ...body, revision: 0 }).expect(200);
    expect(first.body.revision).toBe(1);
    // Même révision de départ (autre onglet) : refusé.
    const stale = await save(siteA, ownerA, { ...body, revision: 0 }).expect(409);
    expect(stale.body.code).toBe('STALE_DRAFT');

    const invalid = structuredClone(draft);
    invalid.business.name = '';
    const refused = await save(siteA, ownerA, { ...body, content: invalid, revision: 1 }).expect(
      400,
    );
    expect(refused.body.issues).toEqual({ 'business.name': 'Ce champ est obligatoire.' });

    const foreign = structuredClone(draft);
    const foreignHero = foreign.sections.find((section) => section.type === 'hero');
    if (foreignHero?.type === 'hero') {
      foreignHero.image = {
        url: 'https://tiers.example.com/a.jpg',
        alt: '',
        width: 10,
        height: 10,
      };
    }
    await save(siteA, ownerA, { ...body, content: foreign, revision: 1 }).expect(400);
    await save(siteA, ownerA, { ...body, primaryColor: '#FDE68A', revision: 1 }).expect(400);
    await save(siteA, ownerA, { ...body, style: 'NEON', revision: 1 }).expect(400);
    // Disposition des sections : modifiable avec l'éditeur avancé (Premium, étape 23 ;
    // les autres formules : advanced-editor.e2e-spec).
    const relaid = structuredClone(draft);
    const relaidHero = relaid.sections.find((section) => section.type === 'hero');
    if (relaidHero?.type === 'hero') relaidHero.variant = 'centered';
    await save(siteA, ownerA, { ...body, content: relaid, revision: 1 }).expect(200);
    const kept = (await editor(siteA, ownerA).expect(200)).body as SiteEditorResponse;
    const keptHero = (kept.draft.content as typeof relaid).sections.find(
      (section) => section.type === 'hero',
    );
    expect(keptHero?.variant).toBe('centered');
    await save(siteA, ownerA, { ...body, revision: 1, extra: true }).expect(400);

    const reopened = (await editor(siteA, ownerA).expect(200)).body as SiteEditorResponse;
    expect(reopened.draft.revision).toBe(2);
    expect(reopened.draft.primaryColor).toBe('#1D4ED8');
  });

  it('montre le brouillon dans l’aperçu signé, jamais sur le site public', async () => {
    const link = (await post(`/api/sites/${siteA}/content/preview`, ownerA).expect(201))
      .body as PreviewLinkResponse;
    const token = new URL(link.url).pathname.split('/')[2] ?? '';
    const preview = await e2e
      .http()
      .get('/api/internal/sites/preview')
      .query({ token })
      .set(INTERNAL_TOKEN_HEADER, DEV_INTERNAL_API_TOKEN)
      .expect(200);
    const site = preview.body as SiteRenderResponse<SiteContent>;
    expect(site.preview).toBe(true);
    expect(site.siteId).toBe(siteA);
    expect(site.content.sections.find((s) => s.type === 'hero')).toMatchObject({
      title: 'Titre du brouillon',
    });

    const live = (await byHost(hostA).expect(200)).body as SiteRenderResponse<SiteContent>;
    expect(live.content.sections.find((s) => s.type === 'hero')).not.toMatchObject({
      title: 'Titre du brouillon',
    });

    // Jeton modifié : refusé, sans révéler de site.
    await e2e
      .http()
      .get('/api/internal/sites/preview')
      .query({ token: `${token.slice(0, -2)}AA` })
      .set(INTERNAL_TOKEN_HEADER, DEV_INTERNAL_API_TOKEN)
      .expect(404);
  });

  it('publie : nouvelle version en ligne, cache invalidé, apparence recopiée', async () => {
    // Révision déjà dépassée (autre onglet) : refusée.
    await post(`/api/sites/${siteA}/content/publish`, ownerA, { revision: 5 }).expect(409);
    const published = await post(`/api/sites/${siteA}/content/publish`, ownerA, {
      revision: 2,
    }).expect(201);
    expect(published.body.version).toBe(2);

    // Le site public sert la nouvelle version dès la réponse (clés Redis supprimées).
    const live = (await byHost(hostA).expect(200)).body as SiteRenderResponse<SiteContent>;
    expect(live.content.sections.find((s) => s.type === 'hero')).toMatchObject({
      title: 'Titre du brouillon',
    });
    expect(live.primaryColor).toBe('#1D4ED8');

    const site = await e2e.prisma.site.findUniqueOrThrow({ where: { id: siteA } });
    expect(site.primaryColor).toBe('#1D4ED8');
    expect(site.cachePurgePendingSince).not.toBeNull();

    const after = (await editor(siteA, ownerA).expect(200)).body as SiteEditorResponse;
    expect(after.draft.revision).toBe(0);
    await post(`/api/sites/${siteA}/content/publish`, ownerA, { revision: 1 }).expect(409);
  });

  it('restaure une version précédente en la republiant', async () => {
    const versions = (
      await e2e.http().get(`/api/sites/${siteA}/content/versions`).set('Cookie', ownerA).expect(200)
    ).body as SiteVersionsResponse;
    expect(versions.items.map((item) => [item.version, item.status])).toEqual([
      [2, 'PUBLISHED'],
      [1, 'ARCHIVED'],
    ]);

    await post(`/api/sites/${siteA}/content/versions/2/restore`, ownerA).expect(400);
    await post(`/api/sites/${siteA}/content/versions/99/restore`, ownerA).expect(404);
    const restored = await post(`/api/sites/${siteA}/content/versions/1/restore`, ownerA).expect(
      201,
    );
    expect(restored.body.version).toBe(3);

    const live = (await byHost(hostA).expect(200)).body as SiteRenderResponse<SiteContent>;
    expect(live.content.sections.find((s) => s.type === 'hero')).not.toMatchObject({
      title: 'Titre du brouillon',
    });
    expect(live.primaryColor.toLowerCase()).toBe('#0b3b33');
    const history = (
      await e2e.http().get(`/api/sites/${siteA}/content/versions`).set('Cookie', ownerA).expect(200)
    ).body as SiteVersionsResponse;
    expect(history.items[0]).toMatchObject({ version: 3, restoredFromVersion: 1 });
  });

  it('refuse de publier sans brouillon (409 NOTHING_TO_PUBLISH)', async () => {
    const refused = await post(`/api/sites/${siteB}/content/publish`, ownerB, {
      revision: 1,
    }).expect(409);
    expect(refused.body.code).toBe('NOTHING_TO_PUBLISH');
  });

  it('ne publie qu’une fois deux publications simultanées du même brouillon', async () => {
    const draft = { content: content('Entreprise editeur-b'), primaryColor: '#1D4ED8' };
    await save(siteB, ownerB, { ...draft, style: 'MODERN', revision: 0 }).expect(200);
    const publish = () => post(`/api/sites/${siteB}/content/publish`, ownerB, { revision: 1 });
    const statuses = (await Promise.all([publish(), publish()])).map((r) => r.status).sort();
    expect(statuses).toEqual([201, 409]);
    const rows = await e2e.prisma.siteContent.findMany({
      where: { siteId: siteB },
      select: { status: true },
    });
    expect(rows.filter((row) => row.status === 'PUBLISHED')).toHaveLength(1);
    expect(rows.filter((row) => row.status === 'DRAFT')).toHaveLength(0);
  });

  it('abandonne le brouillon en cours à la restauration', async () => {
    const draft = { content: content('Brouillon abandonné'), primaryColor: '#1D4ED8' };
    await save(siteB, ownerB, { ...draft, style: 'MODERN', revision: 0 }).expect(200);
    await post(`/api/sites/${siteB}/content/versions/1/restore`, ownerB).expect(201);
    const after = (await editor(siteB, ownerB).expect(200)).body as SiteEditorResponse<SiteContent>;
    expect(after.draft.revision).toBe(0);
    expect(after.draft.content.business.name).toBe('Entreprise editeur-b');
    expect(await e2e.prisma.siteContent.count({ where: { siteId: siteB, status: 'DRAFT' } })).toBe(
      0,
    );
  });

  it('garde au plus SITE_VERSIONS_KEPT versions publiées', async () => {
    const { siteId, cookie } = await seedSite('editeur-historique');
    await e2e.prisma.siteContent.createMany({
      data: Array.from({ length: SITE_VERSIONS_KEPT + 5 }, (_, index) => ({
        siteId,
        version: index + 2,
        status: 'ARCHIVED' as const,
        schemaVersion: SITE_CONTENT_VERSION,
        data: content('Ancienne version') as object,
        primaryColor: '#0b3b33',
        style: 'MODERN' as const,
        publishedAt: new Date(),
      })),
    });
    await post(`/api/sites/${siteId}/content/versions/2/restore`, cookie).expect(201);
    const rows = await e2e.prisma.siteContent.findMany({
      where: { siteId },
      orderBy: { version: 'desc' },
      select: { version: true, status: true },
    });
    expect(rows).toHaveLength(SITE_VERSIONS_KEPT);
    expect(rows[0]).toEqual({ version: SITE_VERSIONS_KEPT + 7, status: 'PUBLISHED' });
  });

  it('garde la typographie du site d’une publication et d’une restauration à l’autre', async () => {
    const { siteId, cookie } = await seedSite('editeur-police');
    await e2e.prisma.site.update({ where: { id: siteId }, data: { font: 'ELEGANT' } });
    await e2e.prisma.siteContent.updateMany({ where: { siteId }, data: { font: 'ELEGANT' } });

    const draft = { content: content('Entreprise editeur-police'), primaryColor: '#1D4ED8' };
    await save(siteId, cookie, { ...draft, style: 'MODERN', revision: 0 }).expect(200);
    await post(`/api/sites/${siteId}/content/publish`, cookie, { revision: 1 }).expect(201);
    expect((await e2e.prisma.site.findUniqueOrThrow({ where: { id: siteId } })).font).toBe(
      'ELEGANT',
    );

    await post(`/api/sites/${siteId}/content/versions/1/restore`, cookie).expect(201);
    const restored = await e2e.prisma.siteContent.findFirstOrThrow({
      where: { siteId, status: 'PUBLISHED' },
    });
    expect(restored.font).toBe('ELEGANT');
  });

  it('répond 503 à une demande d’envoi de photo sans stockage configuré', async () => {
    await post(`/api/sites/${siteA}/media`, ownerA, { contentType: 'image/png', size: 10 }).expect(
      503,
    );
    await post(`/api/sites/${siteA}/media`, ownerA, { contentType: 'image/gif', size: 10 }).expect(
      400,
    );
  });

  it('site multipage : droit transmis au rendu, pages gérées par l’éditeur avancé', async () => {
    const { siteId, cookie, host } = await seedSite('multipage');
    const published = await e2e.prisma.site.findUniqueOrThrow({
      where: { id: siteId },
      select: { publishedContentId: true },
    });
    const pages = [
      {
        slug: 'services',
        title: 'Nos services',
        description: 'Nos services.',
        sections: ['services'],
      },
    ];
    await e2e.prisma.siteContent.update({
      where: { id: published.publishedContentId ?? '' },
      data: { data: { ...content('Entreprise multipage'), pages } as object },
    });

    // Formule Premium sans abonnement (createSite, Stripe non configuré) : multipage.
    const live = (await byHost(host).expect(200)).body as SiteRenderResponse<SiteContent>;
    expect(live.multiPage).toBe(true);
    expect(live.content.pages.map((page) => page.slug)).toEqual(['services']);

    // Pages modifiées (Premium) : une adresse réservée est refusée, une page valide gardée.
    const tampered = {
      ...content('Entreprise multipage'),
      pages: [
        {
          slug: 'mentions-legales',
          title: 'Contact',
          description: 'Contact.',
          sections: ['contact'],
        },
      ],
    };
    const body = { content: tampered, primaryColor: '#0b3b33', style: 'MODERN', revision: 0 };
    await save(siteId, cookie, body).expect(400);
    await save(siteId, cookie, {
      ...body,
      content: { ...content('Entreprise multipage'), pages },
    }).expect(200);
    const opened = (await editor(siteId, cookie).expect(200)).body as SiteEditorResponse;
    expect((opened.draft.content as SiteContent).pages.map((page) => page.slug)).toEqual([
      'services',
    ]);

    // Formule Essentiel : plus de multipage (rendu monopage, pages gardées dans le contenu).
    await e2e.prisma.site.update({
      where: { id: siteId },
      data: { onboarding: { plan: { plan: 'essentiel' } } },
    });
    const redis = e2e.app.get<Redis>(REDIS);
    const keys = await redis.keys('site:*');
    if (keys.length) await redis.del(...keys);
    const essential = (await byHost(host).expect(200)).body as SiteRenderResponse<SiteContent>;
    expect(essential.multiPage).toBe(false);
    expect(essential.content.pages.map((page) => page.slug)).toEqual(['services']);
  });
});

describe('Photos de l’éditeur, avec stockage S3 (e2e)', () => {
  let e2e: E2eApp;
  let available = false;
  let siteA: string;
  let siteB: string;
  let ownerA: string;
  let ownerB: string;

  beforeAll(async () => {
    // En local sans RustFS : ces tests sont ignorés.
    available = (await e2eStorage()) !== null;
    if (!available) return;
    e2e = await createE2eApp(E2E_S3);
    const password = PASSWORD;
    const [emailA, emailB] = [uniqueEmail('photo-a'), uniqueEmail('photo-b')];
    const userA = await createUser(e2e.prisma, emailA, password);
    const userB = await createUser(e2e.prisma, emailB, password);
    siteA = (await createSite(e2e.prisma, userA.id, 'Photos A')).id;
    siteB = (await createSite(e2e.prisma, userB.id, 'Photos B')).id;
    ownerA = await login(e2e, emailA, password);
    ownerB = await login(e2e, emailB, password);
  }, 60_000);

  afterAll(async () => {
    await e2e?.app.close();
  });

  it('envoie une photo par formulaire présigné, limité au dossier du site', async (context) => {
    if (!available) context.skip();
    const created = await e2e
      .http()
      .post(`/api/sites/${siteA}/media`)
      .set('Cookie', ownerA)
      .set('Origin', ORIGIN)
      .send({ contentType: 'image/png', size: 68 })
      .expect(201);
    const upload = created.body as MediaUploadResponse;
    expect(upload.upload.fields['key']).toBe(`uploads/${siteA}/${upload.mediaId}`);

    // Confirmation avant l'envoi : refusée (fichier absent).
    await e2e
      .http()
      .post(`/api/sites/${siteA}/media/${upload.mediaId}/complete`)
      .set('Cookie', ownerA)
      .set('Origin', ORIGIN)
      .expect(400);

    const form = new FormData();
    for (const [name, value] of Object.entries(upload.upload.fields)) form.append(name, value);
    form.append('file', new Blob([new Uint8Array(68)]), 'photo.png');
    expect((await fetch(upload.upload.url, { method: 'POST', body: form })).ok).toBe(true);

    // Un autre site ne voit ni ne confirme cette photo.
    await e2e
      .http()
      .post(`/api/sites/${siteB}/media/${upload.mediaId}/complete`)
      .set('Cookie', ownerB)
      .set('Origin', ORIGIN)
      .expect(404);
    await e2e
      .http()
      .get(`/api/sites/${siteB}/media/${upload.mediaId}`)
      .set('Cookie', ownerB)
      .expect(404);

    const completed = await e2e
      .http()
      .post(`/api/sites/${siteA}/media/${upload.mediaId}/complete`)
      .set('Cookie', ownerA)
      .set('Origin', ORIGIN)
      .expect(202);
    expect(completed.body.status).toBe('PROCESSING');
  });
});
