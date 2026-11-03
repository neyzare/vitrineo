import { type SiteContent } from '@weboria/site-schema';
import {
  DEV_INTERNAL_API_TOKEN,
  INTERNAL_TOKEN_HEADER,
  type SiteEditorResponse,
  type SiteRenderResponse,
} from '@weboria/shared-types';
import {
  createE2eApp,
  createUser,
  E2E_S3,
  type E2eApp,
  login,
  ORIGIN,
  uniqueEmail,
} from './support';

const PASSWORD = 'mot-de-passe-solide';
const STOCK = `${E2E_S3.S3_PUBLIC_URL}/stock/`;

const ACTIVITY = {
  businessName: 'Plomberie Bank',
  phone: '02 38 12 34 56',
  zone: 'Orléans',
  services: ['Dépannage et fuites', 'Chauffe-eau', 'Salle de bain'],
  emergency: false,
};
const LEGAL = {
  siret: '55208131766522',
  legalName: 'Paul Bank',
  legalForm: 'EI',
  director: 'Paul Bank',
  street: '3 rue Jeanne d’Arc',
  postalCode: '45000',
  city: 'Orléans',
};

/** Images d'un contenu qui viennent de la banque d'ambiance. */
function stockImages(content: SiteContent): string[] {
  return content.sections
    .flatMap((section) => {
      if (section.type === 'hero') return section.image ? [section.image.url] : [];
      if (section.type === 'services')
        return section.items.flatMap((item) => item.image?.url ?? []);
      if (section.type === 'gallery') return section.items.map((item) => item.image.url);
      return [];
    })
    .filter((url) => url.startsWith(STOCK));
}

describe('Photos d’ambiance (e2e)', () => {
  let e2e: E2eApp;

  beforeAll(async () => {
    // Adresse publique du stockage seulement : rien n'est lu ni écrit dans le bucket ici.
    e2e = await createE2eApp({ S3_PUBLIC_URL: E2E_S3.S3_PUBLIC_URL });
  });

  afterAll(async () => {
    await e2e.app.close();
  });

  const put = (cookie: string, path: string, body: object) =>
    e2e.http().put(path).set('Cookie', cookie).set('Origin', ORIGIN).send(body);
  const post = (cookie: string, path: string, body: object = {}) =>
    e2e.http().post(path).set('Cookie', cookie).set('Origin', ORIGIN).send(body);

  /** Inscription complète avec `photos` photos d'ambiance ; renvoie le site publié. */
  async function launch(photos: 0 | 3): Promise<{
    siteId: string;
    cookie: string;
    live: SiteRenderResponse<SiteContent>;
  }> {
    const email = uniqueEmail(`stock-${photos}`);
    await createUser(e2e.prisma, email, PASSWORD);
    const cookie = await login(e2e, email, PASSWORD);
    const slug = `plomberie-bank-${photos}-${Date.now()}`;
    const { siteId } = (await post(cookie, '/api/onboarding', { trade: 'plombier' }).expect(201))
      .body as { siteId: string };
    const step = (name: string, body: object) =>
      put(cookie, `/api/sites/${siteId}/onboarding/${name}`, body).expect(200);
    await step('activity', ACTIVITY);
    await step('legal', LEGAL);
    await step('style', { style: 'MODERN', primaryColor: '#0B3B33', font: 'MODERN', photos });
    await step('domain', { slug });
    await step('plan', { plan: 'pro' });
    await post(cookie, `/api/sites/${siteId}/onboarding/launch`).expect(201);
    const live = (
      await e2e
        .http()
        .get('/api/internal/sites/by-host')
        .query({ host: `${slug}.localhost` })
        .set(INTERNAL_TOKEN_HEADER, DEV_INTERNAL_API_TOKEN)
        .expect(200)
    ).body as SiteRenderResponse<SiteContent>;
    return { siteId, cookie, live };
  }

  it('« Aucune » : aucune photo de la banque sur le site', async () => {
    const { live } = await launch(0);
    expect(stockImages(live.content)).toEqual([]);
  });

  it('3 photos : exactement 3, modifiables ensuite, jamais dans la galerie', async () => {
    const { siteId, cookie, live } = await launch(3);
    expect(stockImages(live.content)).toHaveLength(3);

    // L'éditeur propose la banque du métier.
    const editor = (
      await e2e.http().get(`/api/sites/${siteId}/content`).set('Cookie', cookie).expect(200)
    ).body as SiteEditorResponse<SiteContent>;
    expect(editor.stockPhotos).toHaveLength(8);
    const other = editor.stockPhotos[5];
    if (!other) throw new Error('banque vide');

    // Remplacer la photo de l'en-tête par une autre de la banque : accepté.
    const draft = structuredClone(editor.draft.content);
    for (const section of draft.sections) {
      if (section.type === 'hero') section.image = { ...other };
    }
    const body = { content: draft, primaryColor: '#0B3B33', style: 'MODERN', revision: 0 };
    await put(cookie, `/api/sites/${siteId}/content/draft`, body).expect(200);

    // Une photo de la banque dans « Nos réalisations » : refusée.
    const withGallery = structuredClone(draft);
    for (const section of withGallery.sections) {
      if (section.type === 'gallery') section.items = [{ image: { ...other } }];
    }
    await put(cookie, `/api/sites/${siteId}/content/draft`, {
      ...body,
      content: withGallery,
      revision: 1,
    }).expect(400);

    // Une adresse du dossier stock/ hors catalogue : refusée.
    const forged = structuredClone(draft);
    for (const section of forged.sections) {
      if (section.type === 'hero') section.image = { ...other, url: `${STOCK}plombier/99.webp` };
    }
    await put(cookie, `/api/sites/${siteId}/content/draft`, {
      ...body,
      content: forged,
      revision: 1,
    }).expect(400);

    // Une photo de la banque comme logo : refusée.
    await put(cookie, `/api/sites/${siteId}/content/draft`, {
      ...body,
      content: { ...draft, business: { ...draft.business, logo: { ...other } } },
      revision: 1,
    }).expect(400);
  });
});
