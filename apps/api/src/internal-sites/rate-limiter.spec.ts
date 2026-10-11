import { networkOf } from '../common/http/ip-fingerprint';
import { SiteRateLimiter } from './rate-limiter';

describe('networkOf', () => {
  it('garde une IPv4 et ramène une IPv6 à son /64', () => {
    expect(networkOf('203.0.113.9')).toBe('203.0.113.9');
    expect(networkOf('::ffff:203.0.113.9')).toBe('203.0.113.9');
    expect(networkOf('2001:db8:1234:5678:aaaa:bbbb:cccc:dddd')).toBe('2001:db8:1234:5678::/64');
    expect(networkOf('2001:db8:1234:5678::1')).toBe(networkOf('2001:db8:1234:5678:ffff::2'));
    expect(networkOf('2001:db8::1')).toBe('2001:db8:0:0::/64');
  });
});

describe('SiteRateLimiter.ipKey', () => {
  it('produit une empreinte à clé secrète, identique dans un même /64', () => {
    const limiter = (secret: string) =>
      new SiteRateLimiter({} as never, { get: () => secret } as never);
    const a = limiter('secret-a');
    expect(a.ipKey('2001:db8:1:2::1')).toBe(a.ipKey('2001:db8:1:2::9'));
    expect(a.ipKey('203.0.113.9')).not.toBe(limiter('secret-b').ipKey('203.0.113.9'));
  });
});
