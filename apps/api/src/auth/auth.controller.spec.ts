import type { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import type { AppRequest } from '../common/http/request';
import { AuthController } from './auth.controller';
import type { AuthService } from './auth.service';
import type { GoogleAuthService } from './google-auth.service';

const APP = 'http://localhost:4200';
const FLOW = { state: 's', nonce: 'n', codeVerifier: 'v' };

/** Aller-retour complet : le cookie posé au départ est celui relu au retour de Google. */
async function roundTrip(redirect: unknown, finish: () => Promise<unknown>): Promise<string> {
  const google = {
    start: vi.fn().mockResolvedValue({ url: 'https://accounts.google.com/x', flow: FLOW }),
    finish: vi.fn(finish),
  };
  const env: Record<string, string> = { NODE_ENV: 'test', APP_URL: APP };
  const controller = new AuthController(
    {} as AuthService,
    google as unknown as GoogleAuthService,
    { get: (key: string) => env[key] } as unknown as ConfigService<never, true>,
  );
  const cookies: Record<string, string> = {};
  const res = {
    cookie: vi.fn((name: string, value: string) => (cookies[name] = value)),
    clearCookie: vi.fn(),
    redirect: vi.fn(),
  };
  await controller.googleStart(redirect, res as unknown as Response);
  const req = { cookies: { ...cookies }, get: () => undefined } as unknown as AppRequest;
  await controller.googleCallback('code', 's', req, res as unknown as Response);
  return res.redirect.mock.calls[1]?.[0] as string;
}

const success = () => Promise.resolve({ token: 't', expiresAt: new Date() });
const failure = () => Promise.reject(new Error('refus'));

describe('AuthController : Continuer avec Google', () => {
  it('ramène à la page demandée, sinon à l’accueil', async () => {
    expect(await roundTrip('/invitation?token=abc', success)).toBe(`${APP}/invitation?token=abc`);
    expect(await roundTrip(undefined, success)).toBe(APP);
    expect(await roundTrip('//pirate.example', success)).toBe(APP);
  });

  it('garde la page demandée après un échec', async () => {
    expect(await roundTrip('/invitation?token=abc', failure)).toBe(
      `${APP}/connexion?erreur=google&redirect=%2Finvitation%3Ftoken%3Dabc`,
    );
    expect(await roundTrip(undefined, failure)).toBe(`${APP}/connexion?erreur=google`);
  });
});
