import {
  contrastWithWhite,
  DEFAULT_SITE_COLOR,
  isServableDomain,
  normalizeHostname,
  siteColor,
} from './site-rendering';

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

describe('siteColor', () => {
  it('garde une couleur sombre valide et remplace le reste', () => {
    expect(siteColor('#0B3B33')).toBe('#0B3B33');
    expect(siteColor('#FDE68A')).toBe(DEFAULT_SITE_COLOR);
    expect(siteColor('red; background: url(x)')).toBe(DEFAULT_SITE_COLOR);
    expect(contrastWithWhite('#000000')).toBeCloseTo(21);
  });
});
