import type { DnsChecker, DomainRegistrar } from '@weboria/server-domains';
import type { PrismaService } from '@weboria/server-prisma';
import { DomainSyncService, type WorkerDomains } from './domain-sync.service';

const SITE_ID = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';
const DAY = 24 * 60 * 60_000;

function domainRow(overrides: object = {}) {
  return {
    id: 'd1',
    siteId: SITE_ID,
    hostname: 'plomberie-martin.fr',
    type: 'CUSTOM',
    status: 'REGISTERING',
    isPrimary: false,
    managedByWeboria: true,
    verificationToken: null,
    failingSince: null,
    registrarCartId: null,
    registrarOrderId: null,
    registeredAt: null,
    lastIssue: null,
    autoRenew: true,
    expiresAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function setup(
  options: {
    domain?: object | null;
    paid?: boolean;
    dnsOk?: boolean;
    primary?: object | null;
    owns?: boolean;
    cartPrice?: number;
    orderState?: 'pending' | 'delivered' | 'failed' | 'blocked';
    available?: boolean;
    includedDomainRegisteredAt?: Date | null;
  } = {},
) {
  const domain = options.domain === undefined ? domainRow() : options.domain;
  const db = {
    domain: {
      findFirst: vi.fn(async ({ where }: { where: { isPrimary?: boolean } }) =>
        where.isPrimary ? (options.primary ?? null) : domain,
      ),
      findFirstOrThrow: vi.fn().mockResolvedValue(domain),
      findMany: vi.fn().mockResolvedValue([{ hostname: 'plomberie-martin.weboria.fr' }]),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      count: vi.fn().mockResolvedValue(0),
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
    site: {
      findUnique: vi.fn().mockResolvedValue({
        status: 'ACTIVE',
        includedDomainRegisteredAt: options.includedDomainRegisteredAt ?? null,
        publishedContent: {
          data: {
            business: {
              phone: '06 12 34 56 78',
              address: { street: '12 rue des Lilas', postalCode: '45000', city: 'Orléans' },
              legal: {
                legalName: 'Plomberie Martin SARL',
                director: 'Julien Martin',
                siret: '12345678900011',
              },
            },
          },
        },
        members: [{ user: { email: 'julien@example.test' } }],
      }),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    subscription: {
      findUnique: vi
        .fn()
        .mockResolvedValue({ status: options.paid === false ? 'ACTIVE' : 'ACTIVE' }),
    },
    invoice: { count: vi.fn().mockResolvedValue(options.paid === false ? 0 : 1) },
    $queryRaw: vi.fn().mockResolvedValue([]),
  };
  const prisma = {
    ...db,
    $transaction: vi.fn(async (fn: (tx: typeof db) => unknown) => fn(db)),
  };
  const registrar = {
    sandbox: true,
    check: vi.fn().mockResolvedValue({ available: options.available ?? true, priceCents: 699 }),
    createCart: vi.fn().mockResolvedValue({ cartId: 'cart-1', priceCents: 699 }),
    cartPrice: vi.fn().mockResolvedValue(options.cartPrice ?? 699),
    owns: vi.fn().mockResolvedValue(options.owns ?? false),
    checkout: vi.fn().mockResolvedValue({ orderId: 'order-1' }),
    orderState: vi.fn().mockResolvedValue(options.orderState ?? 'delivered'),
    configureDns: vi.fn().mockResolvedValue(undefined),
    setAutoRenew: vi.fn().mockResolvedValue(undefined),
    expiration: vi.fn().mockResolvedValue(new Date('2027-09-29T00:00:00Z')),
  };
  const dns = {
    check: vi
      .fn()
      .mockResolvedValue(
        options.dnsOk === false
          ? { ok: false, issue: 'Enregistrement TXT introuvable.' }
          : { ok: true, issue: null },
      ),
  };
  const domains: WorkerDomains = {
    registrar: registrar as unknown as DomainRegistrar,
    dns: dns as unknown as DnsChecker,
    ingress: { ipv4: '203.0.113.10', ipv6: null, cnameTarget: 'sites.weboria.fr' },
    priceCapCents: 1500,
    billingEnabled: true,
  };
  const redis = { del: vi.fn().mockResolvedValue(1), sadd: vi.fn().mockResolvedValue(1) };
  const queue = { add: vi.fn().mockResolvedValue({}) };
  const sites = { add: vi.fn().mockResolvedValue({}) };
  const service = new DomainSyncService(
    prisma as unknown as PrismaService,
    domains,
    redis as never,
    queue as never,
    sites as never,
  );
  return { service, prisma: db, registrar, dns, queue, sites, redis };
}

const job = { siteId: SITE_ID, domainId: 'd1' };

describe('DomainSyncService.register', () => {
  it('ne commande rien avant le premier paiement de l’abonnement', async () => {
    const { service, registrar } = setup({ paid: false });
    await service.register(job);
    expect(registrar.createCart).not.toHaveBeenCalled();
    expect(registrar.checkout).not.toHaveBeenCalled();
  });

  it('commande au nom de l’entreprise, configure les DNS puis lance la vérification', async () => {
    const { service, registrar, prisma, queue } = setup();
    await service.register(job);
    expect(registrar.createCart).toHaveBeenCalledWith(
      'plomberie-martin.fr',
      expect.objectContaining({
        legalName: 'Plomberie Martin SARL',
        firstName: 'Julien',
        lastName: 'Martin',
        email: 'julien@example.test',
        siren: '123456789',
      }),
    );
    // Panier puis commande enregistrés avant la suite : une relance ne repaie pas.
    expect(prisma.domain.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ registrarCartId: 'cart-1' }) }),
    );
    // Marqueur posé avant de payer, puis identifiant de la commande.
    expect(prisma.domain.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { registrarOrderId: 'checkout-started' } }),
    );
    expect(prisma.domain.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { registrarOrderId: 'order-1' } }),
    );
    expect(registrar.configureDns).toHaveBeenCalled();
    expect(registrar.setAutoRenew).toHaveBeenCalledWith('plomberie-martin.fr', true);
    expect(prisma.domain.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'PENDING_VERIFICATION' }),
      }),
    );
    expect(queue.add).toHaveBeenCalledWith('check-domain', job, expect.anything());
    // Droit au domaine inclus consommé pour 12 mois.
    expect(prisma.site.updateMany).toHaveBeenCalledWith({
      where: { id: expect.any(String) },
      data: { includedDomainRegisteredAt: expect.any(Date) },
    });
  });

  it('abandonne une commande si un domaine inclus a été commandé il y a moins de 12 mois', async () => {
    const { service, registrar, prisma } = setup({
      includedDomainRegisteredAt: new Date(Date.now() - 30 * 86_400_000),
    });
    await service.register(job);
    expect(registrar.createCart).not.toHaveBeenCalled();
    expect(prisma.domain.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'FAILED' }) }),
    );
  });

  it('ne paie jamais un panier dont le prix dépasse le plafond', async () => {
    const { service, registrar, prisma } = setup({
      domain: domainRow({ registrarCartId: 'cart-1' }),
      cartPrice: 9900,
    });
    await service.register(job);
    expect(registrar.checkout).not.toHaveBeenCalled();
    expect(prisma.domain.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'FAILED' }) }),
    );
  });

  it('recrée un panier expiré chez le registrar, puis commande', async () => {
    const { service, registrar, prisma } = setup({
      domain: domainRow({ registrarCartId: 'cart-expire' }),
    });
    registrar.cartPrice.mockResolvedValueOnce(null);
    await service.register(job);
    expect(registrar.createCart).toHaveBeenCalledOnce();
    expect(prisma.domain.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ registrarCartId: 'cart-1' }) }),
    );
    expect(registrar.checkout).toHaveBeenCalledWith('cart-1');
  });

  it('ne rachète pas un domaine déjà à nous (commande perdue lors d’une tentative)', async () => {
    const { service, registrar } = setup({
      domain: domainRow({ registrarCartId: 'cart-1' }),
      owns: true,
    });
    await service.register(job);
    expect(registrar.checkout).not.toHaveBeenCalled();
    expect(registrar.configureDns).toHaveBeenCalled();
  });

  it('attend une commande pas encore livrée', async () => {
    const { service, registrar } = setup({
      domain: domainRow({ registrarCartId: 'cart-1', registrarOrderId: 'order-1' }),
      orderState: 'pending',
    });
    await service.register(job);
    expect(registrar.checkout).not.toHaveBeenCalled();
    expect(registrar.configureDns).not.toHaveBeenCalled();
  });

  it('libère le droit si le nom a été pris entre le choix et le paiement', async () => {
    const { service, registrar, prisma } = setup({ available: false });
    await service.register(job);
    expect(registrar.createCart).not.toHaveBeenCalled();
    expect(prisma.domain.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'FAILED' }) }),
    );
  });

  it('ne repaie jamais un panier dont le paiement a commencé sans réponse', async () => {
    const { service, registrar, prisma } = setup({
      domain: domainRow({ registrarCartId: 'cart-1', registrarOrderId: 'checkout-started' }),
    });
    await service.register(job);
    expect(registrar.checkout).not.toHaveBeenCalled();
    // Pas encore à nous : commande à retrouver, signalée une fois.
    expect(prisma.domain.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { lastIssue: expect.stringContaining('vérification') } }),
    );
    expect(registrar.configureDns).not.toHaveBeenCalled();
  });

  it('signale une commande bloquée chez le registrar (paiement du compte, documents)', async () => {
    const { service, prisma, registrar } = setup({
      domain: domainRow({ registrarCartId: 'cart-1', registrarOrderId: 'order-1' }),
      orderState: 'blocked',
    });
    await service.register(job);
    expect(registrar.configureDns).not.toHaveBeenCalled();
    expect(prisma.domain.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { lastIssue: expect.stringContaining('registrar') } }),
    );
  });
});

describe('DomainSyncService.check', () => {
  const connected = (overrides: object = {}) =>
    domainRow({
      status: 'PENDING_VERIFICATION',
      managedByWeboria: false,
      verificationToken: 'jeton',
      ...overrides,
    });

  it('active un domaine vérifié, en fait l’adresse principale et purge le cache', async () => {
    const { service, dns, prisma, sites, redis } = setup({
      domain: connected(),
      primary: { id: 's1', type: 'SUBDOMAIN', managedByWeboria: false },
    });
    await service.check(job);
    expect(dns.check).toHaveBeenCalledWith({
      hostname: 'plomberie-martin.fr',
      apex: true,
      token: 'jeton',
    });
    expect(prisma.domain.updateMany).toHaveBeenCalledWith({
      where: { siteId: SITE_ID, isPrimary: true },
      data: { isPrimary: false },
    });
    expect(prisma.domain.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'ACTIVE', isPrimary: true }),
      }),
    );
    expect(prisma.site.updateMany).toHaveBeenCalledWith({
      where: { id: SITE_ID, cachePurgePendingSince: null },
      data: { cachePurgePendingSince: expect.any(Date) },
    });
    expect(redis.del).toHaveBeenCalled();
    expect(sites.add).toHaveBeenCalled();
  });

  it('garde le domaine acheté comme adresse principale', async () => {
    const { service, prisma } = setup({
      domain: connected(),
      primary: { id: 'p1', type: 'CUSTOM', managedByWeboria: true },
    });
    await service.check(job);
    expect(prisma.domain.updateMany).not.toHaveBeenCalledWith(
      expect.objectContaining({ data: { isPrimary: false } }),
    );
    expect(prisma.domain.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.not.objectContaining({ isPrimary: true }) }),
    );
  });

  it('note ce qui manque, et abandonne après 7 jours', async () => {
    const { service, prisma } = setup({ domain: connected(), dnsOk: false });
    await service.check(job);
    expect(prisma.domain.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ lastIssue: 'Enregistrement TXT introuvable.' }),
      }),
    );
    const old = setup({
      domain: connected({ createdAt: new Date(Date.now() - 8 * DAY) }),
      dnsOk: false,
    });
    await old.service.check(job);
    expect(old.prisma.domain.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'FAILED' }) }),
    );
  });

  it('désactive un domaine relié qui ne pointe plus vers Weboria depuis 3 jours', async () => {
    const { service, prisma, sites } = setup({
      domain: connected({
        status: 'ACTIVE',
        isPrimary: true,
        failingSince: new Date(Date.now() - 4 * DAY),
      }),
      dnsOk: false,
    });
    await service.check(job);
    expect(prisma.domain.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'FAILED', isPrimary: false }),
      }),
    );
    expect(sites.add).toHaveBeenCalled();
  });

  it('tolère une panne DNS passagère d’un domaine actif', async () => {
    const { service, prisma } = setup({
      domain: connected({ status: 'ACTIVE', isPrimary: true }),
      dnsOk: false,
    });
    await service.check(job);
    expect(prisma.domain.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ failingSince: expect.any(Date) }),
      }),
    );
    expect(prisma.domain.updateMany).not.toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'FAILED' }) }),
    );
  });

  it('ne vérifie jamais un domaine inclus qui n’a pas été acheté', async () => {
    for (const domain of [
      domainRow({ status: 'FAILED', registeredAt: null }),
      domainRow({ status: 'PENDING_VERIFICATION', registeredAt: null }),
      domainRow({ status: 'FAILED', registeredAt: new Date() }),
    ]) {
      const { service, dns, prisma } = setup({ domain });
      await service.check(job);
      expect(dns.check).not.toHaveBeenCalled();
      expect(prisma.domain.updateMany).not.toHaveBeenCalled();
    }
  });

  it('libère un domaine inclus transféré ailleurs par l’artisan', async () => {
    const { service, prisma } = setup({
      domain: domainRow({
        status: 'ACTIVE',
        isPrimary: true,
        registeredAt: new Date(),
        failingSince: new Date(Date.now() - 4 * DAY),
      }),
      dnsOk: false,
      owns: false,
    });
    await service.check(job);
    expect(prisma.domain.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'FAILED', managedByWeboria: false }),
      }),
    );
  });

  it('ne désactive pas un domaine inclus toujours à nous (alerte seulement)', async () => {
    const { service, prisma } = setup({
      domain: domainRow({
        status: 'ACTIVE',
        registeredAt: new Date(),
        failingSince: new Date(Date.now() - 4 * DAY),
      }),
      dnsOk: false,
      owns: true,
    });
    await service.check(job);
    expect(prisma.domain.updateMany).not.toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'FAILED' }) }),
    );
  });
});
