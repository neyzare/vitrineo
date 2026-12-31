import { UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { PrismaService } from '@vitrio/server-prisma';
import { OAuth2Client } from 'google-auth-library';
import { dashboardUrl, GoogleAuthService, type OAuthFlow } from './google-auth.service';
import type { SessionService } from './session.service';

const FLOW: OAuthFlow = { state: 'etat', nonce: 'nonce', codeVerifier: 'verificateur' };

interface FakeUser {
  id: string;
  googleId: string | null;
  emailVerifiedAt: Date | null;
}

function setup(options: {
  byGoogle?: FakeUser | null;
  byEmail?: FakeUser | null;
  payload?: Record<string, unknown>;
}) {
  const payload = {
    sub: 'google-sub',
    email: 'Julien@Example.test',
    email_verified: true,
    nonce: FLOW.nonce,
    given_name: 'Julien',
    family_name: 'Martin',
    ...options.payload,
  };
  vi.spyOn(OAuth2Client.prototype, 'getToken').mockResolvedValue({
    tokens: { id_token: 'id-token' },
  } as never);
  vi.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockResolvedValue({
    getPayload: () => payload,
  } as never);

  const tx = {
    user: {
      findUnique: vi.fn(({ where }: { where: { googleId?: string; email?: string } }) =>
        Promise.resolve(where.googleId ? (options.byGoogle ?? null) : (options.byEmail ?? null)),
      ),
      update: vi.fn().mockResolvedValue({}),
      create: vi.fn().mockResolvedValue({ id: 'nouveau' }),
    },
  };
  const prisma = { $transaction: vi.fn((fn: (client: typeof tx) => unknown) => fn(tx)) };
  const sessions = {
    create: vi.fn().mockResolvedValue({ token: 't', expiresAt: new Date() }),
    revokeToken: vi.fn(),
    revokeAllForUser: vi.fn(),
  };
  const env: Record<string, string> = {
    GOOGLE_OAUTH_CLIENT_ID: 'client-id',
    GOOGLE_OAUTH_CLIENT_SECRET: 'secret',
    GOOGLE_AUTH_REDIRECT_URI: 'http://localhost:3000/api/auth/google/callback',
  };
  const config = { get: (key: string) => env[key] } as unknown as ConfigService<never, true>;
  const service = new GoogleAuthService(
    prisma as unknown as PrismaService,
    sessions as unknown as SessionService,
    config,
  );
  return { service, tx, sessions };
}

const finish = (service: GoogleAuthService, flow: OAuthFlow | null = FLOW, state = FLOW.state) =>
  service.finish({ code: 'code', state }, flow);

describe('GoogleAuthService', () => {
  afterEach(() => vi.restoreAllMocks());

  it('refuse un state différent ou un aller-retour sans cookie', async () => {
    const { service } = setup({});

    await expect(finish(service, FLOW, 'autre')).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(finish(service, null)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('refuse un nonce différent et un e-mail non vérifié par Google', async () => {
    await expect(finish(setup({ payload: { nonce: 'rejeu' } }).service)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    await expect(
      finish(setup({ payload: { email_verified: false } }).service),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('connecte directement un compte déjà lié à ce compte Google', async () => {
    const { service, tx, sessions } = setup({
      byGoogle: { id: 'lie', googleId: 'google-sub', emailVerifiedAt: new Date() },
    });

    await finish(service);

    expect(tx.user.update).not.toHaveBeenCalled();
    expect(sessions.create).toHaveBeenCalledWith('lie', undefined);
  });

  it('crée un compte avec l’e-mail normalisé et vérifié', async () => {
    const { service, tx } = setup({});

    await finish(service);

    expect(tx.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: 'julien@example.test',
          googleId: 'google-sub',
          emailVerifiedAt: expect.any(Date),
        }),
      }),
    );
  });

  it('rattache un compte non vérifié en supprimant son mot de passe et ses sessions', async () => {
    const { service, tx, sessions } = setup({
      byEmail: { id: 'existant', googleId: null, emailVerifiedAt: null },
    });

    await finish(service);

    expect(tx.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ googleId: 'google-sub', passwordHash: null }),
      }),
    );
    expect(sessions.revokeAllForUser).toHaveBeenCalledWith('existant', tx);
  });

  it('rattache un compte vérifié sans toucher à son mot de passe', async () => {
    const { service, tx, sessions } = setup({
      byEmail: { id: 'verifie', googleId: null, emailVerifiedAt: new Date() },
    });

    await finish(service);

    const data = tx.user.update.mock.calls[0]?.[0].data;
    expect(data).not.toHaveProperty('passwordHash');
    expect(sessions.revokeAllForUser).not.toHaveBeenCalled();
  });

  it('refuse un compte déjà lié à un autre compte Google', async () => {
    const { service, sessions } = setup({
      byEmail: { id: 'autre', googleId: 'autre-sub', emailVerifiedAt: new Date() },
    });

    await expect(finish(service)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(sessions.create).not.toHaveBeenCalled();
  });
});

describe('dashboardUrl', () => {
  const APP = 'https://app.vitrio.test';

  it('garde un chemin interne avec ses paramètres', () => {
    expect(dashboardUrl(APP, '/invitation?token=abc')).toBe(`${APP}/invitation?token=abc`);
  });

  it.each([
    undefined,
    ['/a', '/b'],
    'prospects',
    'https://pirate.example',
    '//pirate.example',
    '/\\pirate.example',
    '/\t/pirate.example',
    'javascript:alert(1)',
    `/${'a'.repeat(2000)}`,
  ])('ramène à l’accueil pour %j', (redirect) => {
    expect(dashboardUrl(APP, redirect)).toBe(APP);
  });
});
