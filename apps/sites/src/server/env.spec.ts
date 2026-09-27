import { DEV_INTERNAL_API_TOKEN } from '@vitrio/shared-types';
import { readSitesEnv } from './env';

describe('readSitesEnv', () => {
  it('fournit des valeurs locales hors production', () => {
    expect(readSitesEnv({})).toEqual({
      production: false,
      internalApiUrl: 'http://localhost:3000/api',
      internalApiToken: DEV_INTERNAL_API_TOKEN,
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
    expect(
      readSitesEnv({
        NODE_ENV: 'production',
        INTERNAL_API_URL: 'http://api:3000/api/',
        INTERNAL_API_TOKEN: 'x'.repeat(32),
      }).internalApiUrl,
    ).toBe('http://api:3000/api');
  });
});
