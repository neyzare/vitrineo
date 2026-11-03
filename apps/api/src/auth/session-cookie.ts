import type { CookieOptions, Response } from 'express';

export const SESSION_DURATION_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * En production, préfixe `__Host-` : le cookie est forcément Secure, sur `/`, sans attribut
 * Domain, donc impossible à poser ou à écraser depuis un sous-domaine (sites clients).
 * En local (http), le préfixe est interdit par les navigateurs : nom simple.
 */
export function sessionCookieName(production: boolean): string {
  return production ? '__Host-weboria_session' : 'weboria_session';
}

export function oauthCookieName(production: boolean): string {
  return production ? '__Host-weboria_oauth' : 'weboria_oauth';
}

function baseOptions(production: boolean): CookieOptions {
  return { httpOnly: true, secure: production, sameSite: 'lax', path: '/' };
}

export function setSessionCookie(
  res: Response,
  production: boolean,
  token: string,
  expiresAt: Date,
): void {
  res.cookie(sessionCookieName(production), token, {
    ...baseOptions(production),
    expires: expiresAt,
  });
}

export function clearSessionCookie(res: Response, production: boolean): void {
  res.clearCookie(sessionCookieName(production), baseOptions(production));
}

/** Cookie court de l'aller-retour OAuth (state, nonce, vérificateur PKCE), 10 minutes. */
export function setOauthCookie(res: Response, production: boolean, value: string): void {
  res.cookie(oauthCookieName(production), value, {
    ...baseOptions(production),
    maxAge: 10 * 60 * 1000,
  });
}

export function clearOauthCookie(res: Response, production: boolean): void {
  res.clearCookie(oauthCookieName(production), baseOptions(production));
}
