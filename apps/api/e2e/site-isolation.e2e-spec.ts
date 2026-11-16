import { AdminGuard } from '../src/admin/admin.guard';
import { InternalTokenGuard } from '../src/internal-sites/internal-token.guard';
import { PATH_METADATA } from '@nestjs/common/constants';
import { DiscoveryService, MetadataScanner } from '@nestjs/core';
import type { MeResponse, SiteSummary } from '@vitrio/shared-types';
import { SiteAccessGuard } from '../src/sites/site-access.guard';
import { createE2eApp, createSite, createUser, type E2eApp, login, uniqueEmail } from './support';

describe('Isolation entre sites (e2e)', () => {
  let e2e: E2eApp;
  let siteA: string;
  let siteB: string;
  let closedSite: string;
  let ownerA: string;
  let ownerB: string;
  let editorA: string;

  beforeAll(async () => {
    e2e = await createE2eApp();
    const password = 'un-mot-de-passe';
    const [emailA, emailB, emailEditor] = [
      uniqueEmail('a'),
      uniqueEmail('b'),
      uniqueEmail('editor'),
    ];
    const userA = await createUser(e2e.prisma, emailA, password);
    const userB = await createUser(e2e.prisma, emailB, password);
    const editor = await createUser(e2e.prisma, emailEditor, password);

    siteA = (await createSite(e2e.prisma, userA.id, 'Plomberie A')).id;
    siteB = (await createSite(e2e.prisma, userB.id, 'Coiffure B')).id;
    closedSite = (await createSite(e2e.prisma, userA.id, 'Ancien site', 'CLOSED')).id;
    await e2e.prisma.siteMember.create({
      data: { siteId: siteA, userId: editor.id, role: 'EDITOR' },
    });

    ownerA = await login(e2e, emailA, password);
    ownerB = await login(e2e, emailB, password);
    editorA = await login(e2e, emailEditor, password);
  });

  afterAll(async () => {
    await e2e.app.close();
  });

  it('un membre lit son site avec son rôle', async () => {
    const owner = await e2e.http().get(`/api/sites/${siteA}`).set('Cookie', ownerA).expect(200);
    expect((owner.body as SiteSummary).role).toBe('OWNER');

    const editor = await e2e.http().get(`/api/sites/${siteA}`).set('Cookie', editorA).expect(200);
    expect((editor.body as SiteSummary).role).toBe('EDITOR');
  });

  it('un utilisateur ne voit pas le site d’un autre (404, pas 403)', async () => {
    await e2e.http().get(`/api/sites/${siteB}`).set('Cookie', ownerA).expect(404);
    await e2e.http().get(`/api/sites/${siteA}`).set('Cookie', ownerB).expect(404);
    await e2e.http().get(`/api/sites/${siteB}`).set('Cookie', editorA).expect(404);
  });

  it('répond 404 pour un site fermé, inconnu ou un identifiant mal formé', async () => {
    await e2e.http().get(`/api/sites/${closedSite}`).set('Cookie', ownerA).expect(404);
    await e2e
      .http()
      .get('/api/sites/0198f7a2-0000-7000-8000-000000000000')
      .set('Cookie', ownerA)
      .expect(404);
    await e2e.http().get('/api/sites/pas-un-uuid').set('Cookie', ownerA).expect(404);
    await e2e.http().get("/api/sites/1'%20OR%201=1").set('Cookie', ownerA).expect(404);
  });

  it('exige une session', async () => {
    await e2e.http().get(`/api/sites/${siteA}`).expect(401);
  });

  it('ne liste que les sites de l’utilisateur, sans les sites fermés', async () => {
    const me = await e2e.http().get('/api/auth/me').set('Cookie', ownerA).expect(200);
    expect((me.body as MeResponse).sites.map((site) => site.id)).toEqual([siteA]);
  });

  it('toute route `:siteId` est protégée par SiteAccessGuard', () => {
    const discovery = e2e.app.get(DiscoveryService);
    const scanner = e2e.app.get(MetadataScanner);
    const unprotected: string[] = [];

    for (const wrapper of discovery.getControllers()) {
      const controller = wrapper.metatype as (new (...args: never[]) => object) | null;
      if (!controller || !wrapper.instance) continue;
      const basePath = String(Reflect.getMetadata(PATH_METADATA, controller) ?? '');
      const classGuards: unknown[] = Reflect.getMetadata('__guards__', controller) ?? [];
      const prototype = Object.getPrototypeOf(wrapper.instance) as object;

      for (const method of scanner.getAllMethodNames(prototype)) {
        const handler = (prototype as Record<string, unknown>)[method] as object;
        const path = Reflect.getMetadata(PATH_METADATA, handler);
        if (path === undefined) continue;
        const fullPath = `${basePath}/${String(path)}`;
        const guards: unknown[] = [
          ...classGuards,
          ...(Reflect.getMetadata('__guards__', handler) ?? []),
        ];
        // Routes internes (worker) : réseau interne et jeton partagé, jamais une session.
        const internal = guards.includes(InternalTokenGuard);
        // Administration de Vitrio : tous les sites, réservée aux comptes de ADMIN_EMAILS.
        const admin = guards.includes(AdminGuard);
        if (
          fullPath.includes(':siteId') &&
          !guards.includes(SiteAccessGuard) &&
          !internal &&
          !admin
        ) {
          unprotected.push(`${controller.name}.${method} (${fullPath})`);
        }
      }
    }

    expect(unprotected).toEqual([]);
  });
});
