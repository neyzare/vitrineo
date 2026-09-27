import { isServableDomain, normalizeHostname } from './site-rendering';

describe('normalizeHostname', () => {
  it.each([
    ['Plomberie-Martin.FR', 'plomberie-martin.fr'],
    ['plomberie-martin.localhost:4300', 'plomberie-martin.localhost'],
    ['www.plomberie-martin.fr.', 'www.plomberie-martin.fr'],
  ])('%s → %s', (host, expected) => {
    expect(normalizeHostname(host)).toBe(expected);
  });

  it.each([
    '',
    'localhost',
    'a..b.fr',
    '-bad.fr',
    'evil.fr/path',
    'x.fr?y',
    '127.0.0.1:80@evil.fr',
    'é.fr',
  ])('refuse %s', (host) => {
    expect(normalizeHostname(host)).toBeNull();
  });
});

describe('isServableDomain', () => {
  it('ne sert que les domaines actifs', () => {
    expect(isServableDomain('ACTIVE')).toBe(true);
    for (const status of ['PENDING_VERIFICATION', 'VERIFIED', 'FAILED', 'EXPIRED'] as const) {
      expect(isServableDomain(status)).toBe(false);
    }
  });
});
