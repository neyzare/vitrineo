import { passwordResetDeduplication } from './queues';
import { generateOpaqueToken, normalizeEmail, sha256 } from './tokens';

describe('queues', () => {
  it('dédoublonne les demandes de réinitialisation 5 minutes par e-mail', () => {
    expect(passwordResetDeduplication('abc')).toEqual({ id: 'reset-abc', ttl: 5 * 60_000 });
  });
});

describe('tokens', () => {
  it('génère des jetons de 256 bits différents à chaque appel', () => {
    const token = generateOpaqueToken();

    expect(Buffer.from(token, 'base64url')).toHaveLength(32);
    expect(generateOpaqueToken()).not.toBe(token);
  });

  it('normalise les e-mails et calcule une empreinte stable', () => {
    expect(normalizeEmail('  Julien@Plomberie-Martin.FR ')).toBe('julien@plomberie-martin.fr');
    expect(sha256('a')).toBe(sha256('a'));
    expect(sha256('a')).toHaveLength(64);
  });
});
