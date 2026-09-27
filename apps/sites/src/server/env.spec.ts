import { DEV_INTERNAL_API_TOKEN } from '@vitrio/shared-types';
import { readSitesEnv } from './env';

describe('readSitesEnv', () => {
  it('fournit des valeurs locales hors production', () => {
    expect(readSitesEnv({})).toMatchObject({
      production: false,
      internalApiUrl: 'http://localhost:3000/api',
      internalApiToken: DEV_INTERNAL_API_TOKEN,
      trustProxyHops: 0,
    });
  });

  it('exige l’URL et un jeton de 32 caractères en production', () => {
    expect(() => readSitesEnv({ NODE_ENV: 'production' })).toThrow(/INTERNAL_API_URL/);
    expect(() =>
      readSitesEnv({
        NODE_ENV: 'production',
        INTERNAL_API_URL: 'http://api:3000/api/',
        INTERNAL_API_TOKEN: 'court',
      }),
    ).toThrow(/INTERNAL_API_TOKEN/);
    const production = {
      NODE_ENV: 'production',
      INTERNAL_API_URL: 'http://api:3000/api/',
      INTERNAL_API_TOKEN: 'x'.repeat(32),
    };
    expect(() => readSitesEnv(production)).toThrow(/HOSTING_PROVIDER_NAME/);
    expect(() => readSitesEnv(production)).toThrow(/TURNSTILE_SITE_KEY/);
    expect(
      readSitesEnv({
        ...production,
        HOSTING_PROVIDER_NAME: 'OVH SAS',
        HOSTING_PROVIDER_ADDRESS: '2 rue Kellermann, 59100 Roubaix',
        HOSTING_PROVIDER_PHONE: '09 72 10 10 07',
        TURNSTILE_SITE_KEY: '0x4AAAAAAA',
      }).internalApiUrl,
    ).toBe('http://api:3000/api');
  });

  it('ne lit l’en-tête de commune que derrière un proxy de confiance', () => {
    expect(() => readSitesEnv({ GEO_CITY_HEADER: 'cf-ipcity' })).toThrow(/TRUST_PROXY_HOPS/);
    expect(readSitesEnv({ GEO_CITY_HEADER: 'CF-IPCity', TRUST_PROXY_HOPS: '1' })).toMatchObject({
      trustProxyHops: 1,
      geoCityHeader: 'cf-ipcity',
    });
    expect(() => readSitesEnv({ TRUST_PROXY_HOPS: '9' })).toThrow(/TRUST_PROXY_HOPS/);
  });
});
