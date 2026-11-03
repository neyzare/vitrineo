import type { ConfigService } from '@nestjs/config';
import type { PrismaService } from '@weboria/server-prisma';
import { DEV_TOKEN_ENCRYPTION_KEY, tokenCipherFromEnv } from '@weboria/server-crypto';
import type { Queue } from 'bullmq';
import type Redis from 'ioredis';
import type { ApiEnv } from '../config/env';
import { SearchConsoleService, tokenContext } from './search-console.service';

const SITE = '01921234-0000-7abc-8def-0123456789ab';
const ENV: Record<string, unknown> = {
  GOOGLE_OAUTH_CLIENT_ID: 'client',
  GOOGLE_OAUTH_CLIENT_SECRET: 'secret',
  GOOGLE_OAUTH_REDIRECT_URI: 'http://localhost:3000/api/integrations/google/callback',
  TOKEN_ENCRYPTION_KEY: DEV_TOKEN_ENCRYPTION_KEY,
  TOKEN_ENCRYPTION_KEY_VERSION: 1,
};

function setup(role: 'OWNER' | 'EDITOR' = 'OWNER') {
  const store = new Map<string, string>();
  const redis = {
    set: vi.fn(async (key: string, value: string) => void store.set(key, value)),
    getdel: vi.fn(async (key: string) => {
      const value = store.get(key) ?? null;
      store.delete(key);
      return value;
    }),
  };
  const prisma = {
    siteMember: {
      findUnique: vi.fn().mockResolvedValue({ role, site: { status: 'ACTIVE' } }),
    },
    domain: {
      findMany: vi
        .fn()
        .mockResolvedValue([
          { hostname: 'plomberie-martin.fr', status: 'ACTIVE', isPrimary: true },
        ]),
    },
    integration: { upsert: vi.fn() },
  };
  const queue = { add: vi.fn() };
  const config = { get: (key: string) => ENV[key] } as unknown as ConfigService<ApiEnv, true>;
  const service = new SearchConsoleService(
    prisma as unknown as PrismaService,
    redis as unknown as Redis,
    queue as unknown as Queue,
    config,
  );
  return { service, prisma, queue };
}

async function stateOf(service: SearchConsoleService, userId: string): Promise<string> {
  const url = new URL(await service.start(SITE, userId));
  return url.searchParams.get('state') ?? '';
}

function mockGoogle(service: SearchConsoleService, scope: string) {
  const client = (service as unknown as { client: Record<string, unknown> }).client;
  client['getToken'] = vi.fn().mockResolvedValue({
    tokens: { access_token: 'acces', refresh_token: 'rafraichissement', scope },
  });
  client['getTokenInfo'] = vi.fn().mockResolvedValue({ email: 'julien@example.fr' });
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          siteEntry: [{ siteUrl: 'sc-domain:plomberie-martin.fr', permissionLevel: 'siteOwner' }],
        }),
      ),
    ),
  );
}

describe('SearchConsoleService.finish', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('refuse le state d’un autre utilisateur', async () => {
    const { service } = setup();
    const state = await stateOf(service, 'user-a');
    expect(await service.finish({ code: 'c', state }, 'user-b')).toEqual({
      siteId: null,
      outcome: 'error',
    });
  });

  it('n’accepte un state qu’une fois', async () => {
    const { service } = setup();
    mockGoogle(service, 'https://www.googleapis.com/auth/webmasters.readonly email');
    const state = await stateOf(service, 'user-a');
    expect((await service.finish({ code: 'c', state }, 'user-a')).outcome).toBe('connected');
    expect((await service.finish({ code: 'c', state }, 'user-a')).outcome).toBe('error');
  });

  it('refuse un utilisateur qui n’est plus propriétaire au retour', async () => {
    const { service, prisma } = setup('EDITOR');
    const state = await stateOf(service, 'user-a');
    expect((await service.finish({ code: 'c', state }, 'user-a')).outcome).toBe('error');
    expect(prisma.integration.upsert).not.toHaveBeenCalled();
  });

  it('refuse un consentement sans la case Search Console', async () => {
    const { service, prisma } = setup();
    mockGoogle(service, 'email');
    const state = await stateOf(service, 'user-a');
    expect((await service.finish({ code: 'c', state }, 'user-a')).outcome).toBe('error');
    expect(prisma.integration.upsert).not.toHaveBeenCalled();
  });

  it('chiffre les jetons pour ce site et lance la première synchro', async () => {
    const { service, prisma, queue } = setup();
    mockGoogle(service, 'https://www.googleapis.com/auth/webmasters.readonly email');
    const state = await stateOf(service, 'user-a');
    await service.finish({ code: 'c', state }, 'user-a');

    const saved = prisma.integration.upsert.mock.calls[0]?.[0].create;
    expect(saved).toMatchObject({
      siteId: SITE,
      status: 'CONNECTED',
      externalId: 'sc-domain:plomberie-martin.fr',
      accountEmail: 'julien@example.fr',
    });
    const cipher = tokenCipherFromEnv({
      TOKEN_ENCRYPTION_KEY: DEV_TOKEN_ENCRYPTION_KEY,
      TOKEN_ENCRYPTION_KEY_VERSION: 1,
    });
    expect(cipher.decrypt(saved.refreshTokenEncrypted, 1, tokenContext(SITE))).toBe(
      'rafraichissement',
    );
    expect(() => cipher.decrypt(saved.refreshTokenEncrypted, 1, tokenContext('autre'))).toThrow();
    expect(queue.add).toHaveBeenCalledWith(
      'search-console',
      { siteId: SITE, initial: true },
      expect.anything(),
    );
  });
});
