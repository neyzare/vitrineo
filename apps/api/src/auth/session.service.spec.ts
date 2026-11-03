import type { PrismaService } from '@weboria/server-prisma';
import { sha256 } from '@weboria/server-queues';
import { SessionService } from './session.service';

const DAY = 24 * 60 * 60 * 1000;

function setup(session: Record<string, unknown> | null) {
  const prisma = {
    session: {
      create: vi.fn().mockResolvedValue({}),
      findUnique: vi.fn().mockResolvedValue(session),
      update: vi.fn().mockResolvedValue({}),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
  };
  return { service: new SessionService(prisma as unknown as PrismaService), prisma };
}

const activeSession = (overrides: Record<string, unknown> = {}) => ({
  id: 'session-1',
  expiresAt: new Date(Date.now() + 10 * DAY),
  revokedAt: null,
  lastUsedAt: new Date(),
  createdAt: new Date(Date.now() - DAY),
  user: { id: 'user-1', email: 'a@example.test' },
  ...overrides,
});

describe('SessionService', () => {
  it('ne stocke que l’empreinte du jeton', async () => {
    const { service, prisma } = setup(null);

    const { token } = await service.create('user-1', 'Mozilla/5.0');

    const data = prisma.session.create.mock.calls[0]?.[0].data;
    expect(data.tokenHash).toBe(sha256(token));
    expect(JSON.stringify(data)).not.toContain(token);
  });

  it('valide une session active sans la prolonger si elle a servi récemment', async () => {
    const { service, prisma } = setup(activeSession());

    await expect(service.validate('jeton')).resolves.toMatchObject({
      sessionId: 'session-1',
      renewedUntil: null,
    });
    expect(prisma.session.update).not.toHaveBeenCalled();
  });

  it('prolonge une session inutilisée depuis plus d’un jour', async () => {
    const { service, prisma } = setup(
      activeSession({ lastUsedAt: new Date(Date.now() - 2 * DAY) }),
    );

    const result = await service.validate('jeton');

    expect(result?.renewedUntil).toBeInstanceOf(Date);
    expect(prisma.session.update).toHaveBeenCalledOnce();
  });

  it('refuse une session ouverte depuis plus de 90 jours, même prolongée', async () => {
    const old = activeSession({ createdAt: new Date(Date.now() - 91 * DAY) });
    await expect(setup(old).service.validate('j')).resolves.toBeNull();
  });

  it('refuse une session révoquée, expirée ou inconnue', async () => {
    await expect(
      setup(activeSession({ revokedAt: new Date() })).service.validate('j'),
    ).resolves.toBeNull();
    await expect(
      setup(activeSession({ expiresAt: new Date(Date.now() - 1) })).service.validate('j'),
    ).resolves.toBeNull();
    await expect(setup(null).service.validate('j')).resolves.toBeNull();
  });
});
