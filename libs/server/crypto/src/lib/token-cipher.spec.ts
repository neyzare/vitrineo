import { randomBytes } from 'node:crypto';
import { TokenCipher, tokenCipherFromEnv } from './token-cipher';

const key = () => randomBytes(32).toString('base64');

describe('TokenCipher', () => {
  const k1 = key();
  const k2 = key();

  it('déchiffre ce qu’il a chiffré, avec le même contexte', () => {
    const cipher = new TokenCipher(1, { 1: k1 });
    const { data, keyVersion } = cipher.encrypt('refresh-token', 'site-a:GSC');
    expect(keyVersion).toBe(1);
    expect(Buffer.from(data).toString('utf8')).not.toContain('refresh-token');
    expect(cipher.decrypt(data, keyVersion, 'site-a:GSC')).toBe('refresh-token');
  });

  it('refuse un jeton déplacé sur un autre site ou altéré', () => {
    const cipher = new TokenCipher(1, { 1: k1 });
    const { data } = cipher.encrypt('refresh-token', 'site-a:GSC');
    expect(() => cipher.decrypt(data, 1, 'site-b:GSC')).toThrow();
    const altered = Uint8Array.from(data);
    altered[altered.length - 1] = (altered[altered.length - 1] ?? 0) ^ 1;
    expect(() => cipher.decrypt(altered, 1, 'site-a:GSC')).toThrow();
  });

  it('déchiffre avec une ancienne clé après rotation', () => {
    const old = new TokenCipher(1, { 1: k1 });
    const { data } = old.encrypt('secret', 'ctx');
    const rotated = tokenCipherFromEnv({
      TOKEN_ENCRYPTION_KEY: k2,
      TOKEN_ENCRYPTION_KEY_VERSION: 2,
      TOKEN_ENCRYPTION_OLD_KEYS: `1:${k1}`,
    });
    expect(rotated.decrypt(data, 1, 'ctx')).toBe('secret');
    expect(rotated.encrypt('x', 'ctx').keyVersion).toBe(2);
  });

  it('refuse une clé de mauvaise taille', () => {
    expect(() => new TokenCipher(1, { 1: 'trop-courte' })).toThrow(/32 octets/);
  });
});
