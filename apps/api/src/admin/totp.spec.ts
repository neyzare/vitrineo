import { base32Decode, base32Encode, matchTotp, totpCode } from './totp';

// Secret et valeurs de l'annexe B de la RFC 6238 (SHA-1), ramenées à 6 chiffres.
const SECRET = base32Encode(Buffer.from('12345678901234567890'));

describe('TOTP', () => {
  it.each([
    [59, '287082'],
    [1_111_111_109, '081804'],
    [1_234_567_890, '005924'],
    [20_000_000_000, '353130'],
  ])('suit la RFC 6238 à %i s', (seconds, code) => {
    expect(totpCode(SECRET, Math.floor(seconds / 30))).toBe(code);
    expect(matchTotp(SECRET, code, seconds * 1000)).toBe(Math.floor(seconds / 30));
  });

  it('tolère un pas de décalage, pas deux, et refuse un code mal formé', () => {
    const code = totpCode(SECRET, 1000);
    expect(matchTotp(SECRET, code, 1001 * 30_000)).toBe(1000);
    expect(matchTotp(SECRET, code, 1002 * 30_000)).toBeNull();
    expect(matchTotp(SECRET, '12345')).toBeNull();
  });

  it('encode et décode le base32', () => {
    expect(base32Decode(SECRET).toString()).toBe('12345678901234567890');
    expect(() => base32Decode('1!')).toThrow();
  });
});
