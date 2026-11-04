import { SandboxRegistrar } from '@weboria/server-domains';
import type { PrismaService } from '@weboria/server-prisma';
import type { Queue } from 'bullmq';
import type Redis from 'ioredis';
import type { StripeContext } from '../billing/stripe.module';
import type { InternalSitesService } from '../internal-sites/internal-sites.service';
import type { SiteCacheService } from '../site-cache/site-cache.service';
import type { DomainsContext } from './domains.context';
import { DomainsService } from './domains.service';

const SITE_ID = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';

function setup(
  options: {
    siteStatus?: string;
    subscription?: string | null;
    paidInvoices?: number;
    included?: number;
    existing?: object | null;
    stripe?: boolean;
    served?: boolean;
    includedDomainRegisteredAt?: Date | null;
    domain?: object | null;
  } = {},
) {
  const created = {
    id: 'd1',
    hostname: 'plomberie-martin.fr',
    type: 'CUSTOM',
    status: 'REGISTERING',
    isPrimary: false,
    managedByWeboria: true,
    verificationToken: null,
    expiresAt: null,
    lastCheckedAt: null,
    lastIssue: null,
    createdAt: new Date('2026-09-29T10:00:00Z'),
  };
  const prisma = {
    site: {
      findUniqueOrThrow: vi.fn().mockResolvedValue({ status: options.siteStatus ?? 'ACTIVE' }),
      findUnique: vi.fn().mockResolvedValue({
        onboarding: { legal: { city: 'Orléans' } },
        publishedContent: null,
        includedDomainRegisteredAt: options.includedDomainRegisteredAt ?? null,
      }),
    },
    subscription: {
      findUnique: vi
        .fn()
        .mockResolvedValue(
          options.subscription === null ? null : { status: options.subscription ?? 'ACTIVE' },
        ),
    },
    invoice: { count: vi.fn().mockResolvedValue(options.paidInvoices ?? 1) },
    domain: {
      count: vi.fn().mockResolvedValue(options.included ?? 0),
      findUnique: vi.fn().mockResolvedValue(options.existing ?? null),
      findMany: vi.fn().mockResolvedValue([]),
      findFirst: vi.fn().mockResolvedValue(options.domain ?? null),
      create: vi.fn(async ({ data }: { data: object }) => ({ ...created, ...data })),
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
  };
  const redis = {
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue('OK'),
    multi: () => ({
      incr: () => ({ expire: () => ({ exec: async () => [[null, 1]] }) }),
    }),
  };
  const queue = { add: vi.fn().mockResolvedValue({}) };
  const ctx: DomainsContext = {
    registrar: new SandboxRegistrar(),
    ingress: { ipv4: '203.0.113.10', ipv6: null, cnameTarget: 'sites.weboria.fr' },
    baseDomain: 'weboria.fr',
    priceCapCents: 1000,
    tlds: ['fr', 'com'],
  };
  const sites = { isServedHost: vi.fn().mockResolvedValue(options.served ?? true) };
  const service = new DomainsService(
    prisma as unknown as PrismaService,
    redis as unknown as Redis,
    ctx,
    queue as unknown as Queue,
    { invalidate: vi.fn() } as unknown as SiteCacheService,
    sites as unknown as InternalSitesService,
    options.stripe === false ? null : ({} as StripeContext),
  );
  return { service, prisma, queue, sites };
}

describe('DomainsService', () => {
  it('propose des noms inclus sous le plafond, et dit pourquoi les autres ne le sont pas', async () => {
    const { service } = setup();
    const { suggestions } = await service.search(SITE_ID, 'u1', 'Plomberie Martin');
    expect(suggestions).toEqual([
      { hostname: 'plomberie-martin.fr', available: true, included: true, reason: null },
      // 10,99 € HT par an : au-dessus du plafond de 10 €.
      {
        hostname: 'plomberie-martin.com',
        available: true,
        included: false,
        reason: 'Non inclus dans la formule',
      },
      expect.objectContaining({ hostname: 'martin-plomberie.fr', included: true }),
      expect.objectContaining({ hostname: 'plomberie-martin-orleans.fr', included: true }),
      expect.objectContaining({ hostname: 'plomberiemartin.fr', included: true }),
    ]);
  });

  it('refuse l’achat sans abonnement payé et à jour', async () => {
    for (const options of [
      { subscription: 'PAST_DUE' },
      { subscription: 'TRIALING' },
      { subscription: null },
      { paidInvoices: 0 },
      { siteStatus: 'SUSPENDED' },
    ]) {
      const { service, prisma } = setup(options);
      await expect(service.purchase(SITE_ID, 'plomberie-martin.fr')).rejects.toMatchObject({
        response: { code: 'SUBSCRIPTION_REQUIRED' },
      });
      expect(prisma.domain.create).not.toHaveBeenCalled();
    }
  });

  it('commande le domaine inclus une seule fois par site', async () => {
    const { service, queue } = setup();
    await expect(service.purchase(SITE_ID, 'plomberie-martin.fr')).resolves.toMatchObject({
      status: 'REGISTERING',
      managedByWeboria: true,
    });
    expect(queue.add).toHaveBeenCalledWith(
      'register-domain',
      { siteId: SITE_ID, domainId: 'd1' },
      { jobId: 'register-d1' },
    );
    const { service: used } = setup({ included: 1 });
    await expect(used.purchase(SITE_ID, 'plomberie-martin.fr')).rejects.toMatchObject({
      response: { code: 'INCLUDED_DOMAIN_USED' },
    });
    // Domaine inclus commandé il y a 30 jours puis transféré et retiré du site : pas un second.
    const { service: transferred } = setup({
      includedDomainRegisteredAt: new Date(Date.now() - 30 * 86_400_000),
    });
    await expect(transferred.purchase(SITE_ID, 'plomberie-martin.fr')).rejects.toMatchObject({
      response: { code: 'INCLUDED_DOMAIN_USED' },
    });
  });

  it('remet le code de transfert 60 jours après l’achat, ou dès la fin de l’abonnement', async () => {
    const bought = (days: number) => ({
      id: 'd1',
      hostname: 'plomberie-martin.fr',
      type: 'CUSTOM',
      status: 'ACTIVE',
      isPrimary: true,
      managedByWeboria: true,
      registeredAt: new Date(Date.now() - days * 86_400_000),
    });
    const { service: recent } = setup({ domain: bought(10) });
    await expect(recent.transferCode(SITE_ID, 'd1')).rejects.toThrow(/60 jours après l’achat/);
    const { service: old } = setup({ domain: bought(61) });
    await expect(old.transferCode(SITE_ID, 'd1')).resolves.toMatchObject({
      hostname: 'plomberie-martin.fr',
    });
    const { service: ended } = setup({ domain: bought(10), subscription: 'CANCELED' });
    await expect(ended.transferCode(SITE_ID, 'd1')).resolves.toMatchObject({
      hostname: 'plomberie-martin.fr',
    });
  });

  it('refuse un nom pris, hors plafond ou sur une extension non proposée', async () => {
    const { service } = setup();
    await expect(service.purchase(SITE_ID, 'plombier-orleans.fr')).rejects.toMatchObject({
      response: { code: 'DOMAIN_UNAVAILABLE' },
    });
    await expect(service.purchase(SITE_ID, 'plomberie-martin.com')).rejects.toMatchObject({
      response: { code: 'DOMAIN_NOT_INCLUDED' },
    });
    await expect(service.purchase(SITE_ID, 'plomberie-martin.net')).rejects.toMatchObject({
      response: { code: 'DOMAIN_NOT_INCLUDED' },
    });
    await expect(service.purchase(SITE_ID, 'www.site.plomberie-martin.fr')).rejects.toMatchObject({
      response: { code: 'DOMAIN_NOT_INCLUDED' },
    });
  });

  it('relie un domaine avec un jeton de propriété, et lance sa vérification', async () => {
    const { service, queue } = setup();
    const domain = await service.connect(SITE_ID, 'https://www.Martin-Plomberie.fr/');
    expect(domain).toMatchObject({
      hostname: 'martin-plomberie.fr',
      status: 'PENDING_VERIFICATION',
    });
    expect(domain.dns?.map((record) => record.type)).toEqual(['TXT', 'A', 'CNAME']);
    expect(queue.add).toHaveBeenCalledWith(
      'check-domain',
      { siteId: SITE_ID, domainId: 'd1' },
      expect.objectContaining({ jobId: expect.stringMatching(/^check-d1-\d+$/) }),
    );
  });

  it('laisse un autre site reprendre une demande jamais vérifiée (la preuve TXT départage)', async () => {
    const stale = {
      siteId: 'autre-site',
      type: 'CUSTOM',
      managedByWeboria: false,
      status: 'PENDING_VERIFICATION',
      createdAt: new Date(Date.now() - 2 * 24 * 60 * 60_000),
      verifiedAt: null,
      updatedAt: new Date(),
    };
    const { service, prisma } = setup({ existing: stale });
    await expect(service.connect(SITE_ID, 'martin.fr')).resolves.toMatchObject({
      status: 'PENDING_VERIFICATION',
    });
    expect(prisma.domain.deleteMany).toHaveBeenCalledWith({
      where: expect.objectContaining({ hostname: 'martin.fr', siteId: { not: SITE_ID } }),
    });
    // Demande récente : l'autre compte a 24 h pour prouver la propriété.
    const { service: fresh } = setup({ existing: { ...stale, createdAt: new Date() } });
    await expect(fresh.connect(SITE_ID, 'martin.fr')).rejects.toThrow(/réessayez dans 24 h/);
  });

  it('ne libère pas un domaine vérifié puis en panne depuis quelques jours', async () => {
    const failed = {
      siteId: 'autre-site',
      type: 'CUSTOM',
      managedByWeboria: false,
      status: 'FAILED',
      createdAt: new Date(Date.now() - 90 * 24 * 60 * 60_000),
      verifiedAt: new Date(Date.now() - 60 * 24 * 60 * 60_000),
      updatedAt: new Date(Date.now() - 4 * 24 * 60 * 60_000),
    };
    const { service } = setup({ existing: failed });
    await expect(service.connect(SITE_ID, 'martin.fr')).rejects.toThrow(/déjà utilisé/);
    const { service: never } = setup({ existing: { ...failed, verifiedAt: null } });
    await expect(never.connect(SITE_ID, 'martin.fr')).resolves.toMatchObject({
      status: 'PENDING_VERIFICATION',
    });
  });

  it('refuse de relier un domaine déjà utilisé ou une adresse Weboria', async () => {
    const { service } = setup({
      existing: {
        siteId: 'autre-site',
        type: 'CUSTOM',
        managedByWeboria: false,
        status: 'ACTIVE',
        createdAt: new Date(),
      },
    });
    await expect(service.connect(SITE_ID, 'martin.fr')).rejects.toMatchObject({
      response: { code: 'DOMAIN_TAKEN' },
    });
    const { service: fresh } = setup();
    await expect(fresh.connect(SITE_ID, 'martin.weboria.fr')).rejects.toMatchObject({
      response: { code: 'INVALID_DOMAIN' },
    });
  });

  it('n’autorise un certificat que pour le domaine servi d’un client (www compris)', async () => {
    const { service, sites } = setup();
    await expect(service.allowsCertificate('www.plomberie-martin.fr')).resolves.toBe(true);
    expect(sites.isServedHost).toHaveBeenCalledWith('plomberie-martin.fr');
    // Sous-domaines Weboria : certificat générique, jamais à la demande.
    await expect(service.allowsCertificate('martin.weboria.fr')).resolves.toBe(false);
    await expect(service.allowsCertificate('pas un domaine')).resolves.toBe(false);
    const { service: unknown } = setup({ served: false });
    await expect(unknown.allowsCertificate('inconnu.fr')).resolves.toBe(false);
  });

  it('refuse un certificat si la base ou Redis ne répondent pas', async () => {
    const { service, sites } = setup();
    sites.isServedHost.mockRejectedValueOnce(new Error('Redis'));
    await expect(service.allowsCertificate('plomberie-martin.fr')).resolves.toBe(false);
  });
});
