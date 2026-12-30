import { REAUTH_ATTEMPTS, ReauthService } from './reauth.service';

function setup(options: { passwordHash?: string | null; sessionAgeMs?: number } = {}) {
  let attempts = 0;
  const multi = {
    incr: () => multi,
    expire: () => multi,
    exec: async () => [
      [null, ++attempts],
      [null, 1],
    ],
  };
  const redis = { multi: () => multi, del: vi.fn(async () => (attempts = 0)) };
  const prisma = {
    user: {
      findUniqueOrThrow: async () => ({
        passwordHash: options.passwordHash === undefined ? 'hash' : options.passwordHash,
      }),
    },
    session: {
      findUnique: async () => ({
        createdAt: new Date(Date.now() - (options.sessionAgeMs ?? 0)),
      }),
    },
  };
  const passwords = {
    verifyOrWaste: vi.fn(async (_hash: string, value: string) => value === 'ok'),
  };
  return {
    service: new ReauthService(prisma as never, passwords as never, redis as never),
    passwords,
  };
}

const WHO = { userId: 'u1', sessionId: 's1' };

describe('ReauthService', () => {
  it('exige le bon mot de passe', async () => {
    const { service } = setup();
    await expect(service.assert({ ...WHO, password: 'ok' })).resolves.toBeUndefined();
    await expect(service.assert({ ...WHO, password: 'faux' })).rejects.toMatchObject({
      status: 403,
    });
    await expect(service.assert(WHO)).rejects.toMatchObject({ status: 403 });
  });

  it('bloque après trop d’essais, même avec le bon mot de passe', async () => {
    const { service, passwords } = setup();
    for (let i = 0; i < REAUTH_ATTEMPTS; i++) {
      await expect(service.assert({ ...WHO, password: 'faux' })).rejects.toMatchObject({
        status: 403,
      });
    }
    await expect(service.assert({ ...WHO, password: 'ok' })).rejects.toMatchObject({ status: 429 });
    expect(passwords.verifyOrWaste).toHaveBeenCalledTimes(REAUTH_ATTEMPTS);
  });

  it('compte Google seul : connexion de moins de 15 minutes', async () => {
    const recent = setup({ passwordHash: null, sessionAgeMs: 60_000 });
    await expect(recent.service.assert(WHO)).resolves.toBeUndefined();
    const old = setup({ passwordHash: null, sessionAgeMs: 16 * 60_000 });
    await expect(old.service.assert(WHO)).rejects.toMatchObject({
      response: { code: 'REAUTH_REQUIRED' },
    });
  });
});
