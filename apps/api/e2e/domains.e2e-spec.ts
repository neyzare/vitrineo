import { DEV_INTERNAL_API_TOKEN, type SiteDomainsResponse } from '@weboria/shared-types';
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

describe('Noms de domaine (e2e)', () => {
  let e2e: E2eApp;
  const suffix = Date.now();

  async function owner(label: string): Promise<{ siteId: string; cookie: string }> {
    const email = uniqueEmail(label);
    const user = await createUser(e2e.prisma, email, PASSWORD);
    const { id } = await createSite(e2e.prisma, user.id, `Site ${label}`);
    return { siteId: id, cookie: await login(e2e, email, PASSWORD) };
  }

  const ask = (domain: string, token = DEV_INTERNAL_API_TOKEN) =>
    e2e.http().get('/api/internal/domains/check').query({ token, domain });

  beforeAll(async () => {
    e2e = await createE2eApp();
  });

  afterAll(async () => {
    await e2e.app.close();
  });

  it('relie un domaine, donne les DNS à créer, et l’isole des autres sites', async () => {
    const martin = await owner('domaine-relie');
    const hostname = `plomberie-${suffix}.test`;
    const created = await e2e
      .http()
      .post(`/api/sites/${martin.siteId}/domains/connect`)
      .set('Cookie', martin.cookie)
      .set('Origin', ORIGIN)
      .send({ hostname: `https://www.${hostname}/` })
      .expect(201);
    expect(created.body).toMatchObject({ hostname, status: 'PENDING_VERIFICATION' });
    expect(created.body.dns[0]).toMatchObject({ type: 'TXT', name: `_weboria.${hostname}` });

    const list = (
      await e2e.http().get(`/api/sites/${martin.siteId}/domains`).set('Cookie', martin.cookie)
    ).body as SiteDomainsResponse;
    expect(list.domains.map((domain) => domain.hostname)).toContain(hostname);

    // Un autre artisan ne peut ni le relier à son tour, ni agir sur le domaine de Martin.
    const other = await owner('domaine-autre');
    const refused = await e2e
      .http()
      .post(`/api/sites/${other.siteId}/domains/connect`)
      .set('Cookie', other.cookie)
      .set('Origin', ORIGIN)
      .send({ hostname })
      .expect(409);
    expect(refused.body.code).toBe('DOMAIN_TAKEN');
    await e2e
      .http()
      .delete(`/api/sites/${other.siteId}/domains/${created.body.id}`)
      .set('Cookie', other.cookie)
      .set('Origin', ORIGIN)
      .expect(404);
    await e2e
      .http()
      .delete(`/api/sites/${martin.siteId}/domains/${created.body.id}`)
      .set('Cookie', other.cookie)
      .set('Origin', ORIGIN)
      .expect(404);
  });

  it('refuse une adresse Weboria ou un nom invalide', async () => {
    const { siteId, cookie } = await owner('domaine-invalide');
    for (const hostname of ['martin.localhost', '192.168.1.10', 'martin']) {
      const refused = await e2e
        .http()
        .post(`/api/sites/${siteId}/domains/connect`)
        .set('Cookie', cookie)
        .set('Origin', ORIGIN)
        .send({ hostname })
        .expect(400);
      expect(refused.body.code).toBe('INVALID_DOMAIN');
    }
  });

  describe('ask de Caddy (on-demand TLS)', () => {
    it('exige le jeton interne', async () => {
      await ask('plomberie.test', '').expect(401);
      await ask('plomberie.test', 'faux-jeton-'.repeat(4)).expect(401);
    });

    it('refuse un domaine non enregistré ou pas encore actif', async () => {
      await ask(`inconnu-${suffix}.test`).expect(404);
      const { siteId } = await owner('domaine-en-attente');
      const hostname = `attente-${suffix}.test`;
      await e2e.prisma.domain.create({
        data: { siteId, hostname, type: 'CUSTOM', status: 'PENDING_VERIFICATION' },
      });
      await ask(hostname).expect(404);
    });

    it('accepte un domaine actif d’un site en ligne, et son www', async () => {
      const { siteId } = await owner('domaine-actif');
      const hostname = `actif-${suffix}.test`;
      await e2e.prisma.domain.create({
        data: { siteId, hostname, type: 'CUSTOM', status: 'ACTIVE', verifiedAt: new Date() },
      });
      await ask(hostname).expect(200);
      await ask(`www.${hostname}`).expect(200);
    });

    it('refuse les sous-domaines Weboria (certificat générique)', async () => {
      const { siteId } = await owner('domaine-sous');
      const hostname = `sous-${suffix}.localhost`;
      await e2e.prisma.domain.create({
        data: { siteId, hostname, type: 'SUBDOMAIN', status: 'ACTIVE', isPrimary: true },
      });
      await ask(hostname).expect(404);
    });
  });
});
