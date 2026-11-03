import type { ConfigService } from '@nestjs/config';
import { PREVIEW_TOKEN_PATTERN } from '@weboria/shared-types';
import type { ApiEnv } from '../config/env';
import { PreviewTokenService } from './preview-token.service';

const SITE_ID = '0198f7a2-1111-7000-8000-000000000001';

function service(secret = 'x'.repeat(40)): PreviewTokenService {
  return new PreviewTokenService({ get: () => secret } as unknown as ConfigService<ApiEnv, true>);
}

describe('PreviewTokenService', () => {
  it('signe un jeton lisible par le serveur de rendu, valable 30 minutes', () => {
    const now = Date.UTC(2026, 8, 27, 10, 0, 0);
    const { token, expiresAt } = service().sign(SITE_ID, now);
    expect(token).toMatch(PREVIEW_TOKEN_PATTERN);
    expect(expiresAt.toISOString()).toBe('2026-09-27T10:30:00.000Z');
    expect(service().verify(token, now + 29 * 60_000)).toBe(SITE_ID);
    expect(service().verify(token, now + 30 * 60_000)).toBeNull();
  });

  it('refuse un jeton modifié ou signé avec une autre clé', () => {
    const { token } = service().sign(SITE_ID);
    const [payload, signature] = token.split('.') as [string, string];
    const other = Buffer.from(
      JSON.stringify({ s: '0198f7a2-2222-7000-8000-000000000002', e: 9_999_999_999 }),
    ).toString('base64url');
    expect(service().verify(`${other}.${signature}`)).toBeNull();
    expect(service('y'.repeat(40)).verify(token)).toBeNull();
    const tampered = `${signature.slice(0, -1)}${signature.endsWith('A') ? 'B' : 'A'}`;
    expect(service().verify(`${payload}.${tampered}`)).toBeNull();
    expect(service().verify('pas-un-jeton')).toBeNull();
  });
});
