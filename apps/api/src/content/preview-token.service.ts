import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { PREVIEW_TOKEN_PATTERN, PREVIEW_TOKEN_TTL_SECONDS } from '@weboria/shared-types';
import type { ApiEnv } from '../config/env';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Contexte de la signature : une signature d'un autre usage de la clé n'est jamais acceptée. */
const PURPOSE = 'weboria-preview-v1';

/**
 * Jetons des liens d'aperçu du brouillon : `<données>.<signature>` en base64url, où les
 * données sont `{ s: siteId, e: expiration }` et la signature un HMAC-SHA256
 * (PREVIEW_TOKEN_SECRET). Sans état : rien n'est stocké, le jeton expire seul (30 min).
 *
 * Le jeton donne seulement la lecture du brouillon d'un site, dans l'iframe de l'éditeur.
 */
@Injectable()
export class PreviewTokenService {
  private readonly secret: string;

  constructor(config: ConfigService<ApiEnv, true>) {
    this.secret = config.get('PREVIEW_TOKEN_SECRET', { infer: true });
  }

  sign(siteId: string, now = Date.now()): { token: string; expiresAt: Date } {
    const expiresAt = new Date(now + PREVIEW_TOKEN_TTL_SECONDS * 1000);
    const payload = Buffer.from(
      JSON.stringify({ s: siteId, e: Math.floor(expiresAt.getTime() / 1000) }),
    ).toString('base64url');
    return { token: `${payload}.${this.signature(payload)}`, expiresAt };
  }

  /** Site désigné par un jeton valide et non expiré, sinon `null`. */
  verify(token: string, now = Date.now()): string | null {
    if (!PREVIEW_TOKEN_PATTERN.test(token)) return null;
    const [payload = '', signature = ''] = token.split('.');
    const expected = Buffer.from(this.signature(payload));
    const received = Buffer.from(signature);
    if (received.length !== expected.length || !timingSafeEqual(received, expected)) return null;
    try {
      const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
        s?: unknown;
        e?: unknown;
      };
      if (typeof data.s !== 'string' || !UUID.test(data.s)) return null;
      if (typeof data.e !== 'number' || data.e * 1000 <= now) return null;
      return data.s;
    } catch {
      return null;
    }
  }

  private signature(payload: string): string {
    return createHmac('sha256', this.secret).update(`${PURPOSE}.${payload}`).digest('base64url');
  }
}
