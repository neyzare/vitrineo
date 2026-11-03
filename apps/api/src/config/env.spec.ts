import { DEV_INTERNAL_API_TOKEN } from '@weboria/shared-types';
import { validateApiEnv } from './env';

const validEnv = {
  DATABASE_URL: 'postgresql://vitrio:vitrio@localhost:5433/vitrio',
  REDIS_URL: 'redis://localhost:6379',
  APP_URL: 'http://localhost:4200',
};

/** Noms de domaine de production (registrar OVH, proxy des sites). */
const PRODUCTION_DOMAINS = {
  DOMAINS_REGISTRAR: 'ovh',
  OVH_APP_KEY: 'ak',
  OVH_APP_SECRET: 'as',
  OVH_CONSUMER_KEY: 'ck',
  SITES_INGRESS_IPV4: '203.0.113.10',
  SITES_CNAME_TARGET: 'sites.weboria.fr',
};

describe('validateApiEnv', () => {
  it('applique les valeurs par défaut', () => {
    expect(validateApiEnv(validEnv)).toMatchObject({
      NODE_ENV: 'development',
      PORT: 3000,
      TRUST_PROXY_HOPS: 0,
      AUTH_RATE_LIMIT_PER_MINUTE: 10,
    });
  });

  it('échoue si une variable obligatoire manque', () => {
    expect(() => validateApiEnv({ ...validEnv, DATABASE_URL: undefined })).toThrow(
      /Configuration invalide/,
    );
  });

  it('accepte Google entièrement configuré ou absent, pas à moitié', () => {
    const google = {
      GOOGLE_OAUTH_CLIENT_ID: 'id',
      GOOGLE_OAUTH_CLIENT_SECRET: 'secret',
      GOOGLE_AUTH_REDIRECT_URI: 'http://localhost:3000/api/auth/google/callback',
    };

    expect(validateApiEnv({ ...validEnv, ...google }).GOOGLE_OAUTH_CLIENT_ID).toBe('id');
    expect(
      validateApiEnv({ ...validEnv, GOOGLE_OAUTH_CLIENT_ID: '' }).GOOGLE_OAUTH_CLIENT_ID,
    ).toBeUndefined();
    expect(() => validateApiEnv({ ...validEnv, GOOGLE_OAUTH_CLIENT_ID: 'id' })).toThrow(
      /vont ensemble/,
    );
  });

  it('exige un jeton interne en production, et le fournit en développement', () => {
    expect(validateApiEnv(validEnv).INTERNAL_API_TOKEN).toBe(DEV_INTERNAL_API_TOKEN);
    expect(() => validateApiEnv({ ...validEnv, NODE_ENV: 'production' })).toThrow(
      /INTERNAL_API_TOKEN est obligatoire/,
    );
    expect(() =>
      validateApiEnv({ ...validEnv, NODE_ENV: 'production', INTERNAL_API_TOKEN: 'court' }),
    ).toThrow(/Configuration invalide/);
    const token = 'x'.repeat(32);
    const production = {
      ...validEnv,
      NODE_ENV: 'production',
      STRIPE_SECRET_KEY: 'sk_live_test',
      STRIPE_WEBHOOK_SECRET: 'whsec_test',
      ...PRODUCTION_DOMAINS,
      SITES_BASE_DOMAIN: 'weboria.fr',
      INTERNAL_API_TOKEN: token,
      IP_HASH_SECRET: 'y'.repeat(32),
      PREVIEW_TOKEN_SECRET: 'z'.repeat(32),
      SITES_PREVIEW_URL: 'https://apercu.weboria.fr',
    };
    expect(() => validateApiEnv(production)).toThrow(/TURNSTILE_SECRET_KEY est obligatoire/);
    expect(() =>
      validateApiEnv({ ...production, TURNSTILE_SECRET_KEY: 'secret', IP_HASH_SECRET: '' }),
    ).toThrow(/IP_HASH_SECRET est obligatoire/);
    expect(
      validateApiEnv({ ...production, TURNSTILE_SECRET_KEY: 'secret' }).INTERNAL_API_TOKEN,
    ).toBe(token);
  });

  it('protège l’aperçu des brouillons en production', () => {
    expect(validateApiEnv(validEnv).SITES_PREVIEW_URL).toBe('http://apercu.localhost:4300');
    const production = {
      ...validEnv,
      NODE_ENV: 'production',
      STRIPE_SECRET_KEY: 'sk_live_test',
      STRIPE_WEBHOOK_SECRET: 'whsec_test',
      ...PRODUCTION_DOMAINS,
      SITES_BASE_DOMAIN: 'weboria.fr',
      INTERNAL_API_TOKEN: 'x'.repeat(32),
      IP_HASH_SECRET: 'y'.repeat(32),
      TURNSTILE_SECRET_KEY: 'secret',
    };
    expect(() => validateApiEnv(production)).toThrow(/PREVIEW_TOKEN_SECRET est obligatoire/);
    expect(() =>
      validateApiEnv({
        ...production,
        PREVIEW_TOKEN_SECRET: 'z'.repeat(32),
        SITES_PREVIEW_URL: 'http://apercu.weboria.fr',
      }),
    ).toThrow(/SITES_PREVIEW_URL doit être en https/);
  });

  it('ne met un site en ligne sans paiement qu’hors production, sauf choix explicite', () => {
    expect(validateApiEnv(validEnv).ONBOARDING_FREE_LAUNCH).toBe(true);
    expect(
      validateApiEnv({ ...validEnv, ONBOARDING_FREE_LAUNCH: 'false' }).ONBOARDING_FREE_LAUNCH,
    ).toBe(false);
    const production = {
      ...validEnv,
      NODE_ENV: 'production',
      STRIPE_SECRET_KEY: 'sk_live_test',
      STRIPE_WEBHOOK_SECRET: 'whsec_test',
      ...PRODUCTION_DOMAINS,
      SITES_BASE_DOMAIN: 'weboria.fr',
      INTERNAL_API_TOKEN: 'x'.repeat(32),
      IP_HASH_SECRET: 'y'.repeat(32),
      PREVIEW_TOKEN_SECRET: 'z'.repeat(32),
      SITES_PREVIEW_URL: 'https://apercu.weboria.fr',
      TURNSTILE_SECRET_KEY: 'secret',
    };
    expect(validateApiEnv(production).ONBOARDING_FREE_LAUNCH).toBe(false);
  });

  it('exige le domaine des sous-domaines en production', () => {
    const production = {
      ...validEnv,
      NODE_ENV: 'production',
      STRIPE_SECRET_KEY: 'sk_live_test',
      STRIPE_WEBHOOK_SECRET: 'whsec_test',
      ...PRODUCTION_DOMAINS,
      INTERNAL_API_TOKEN: 'x'.repeat(32),
      IP_HASH_SECRET: 'y'.repeat(32),
      PREVIEW_TOKEN_SECRET: 'z'.repeat(32),
      SITES_PREVIEW_URL: 'https://apercu.weboria.fr',
      TURNSTILE_SECRET_KEY: 'secret',
    };
    expect(() => validateApiEnv(production)).toThrow(/SITES_BASE_DOMAIN est obligatoire/);
    expect(
      validateApiEnv({ ...production, SITES_BASE_DOMAIN: 'weboria.fr' }).SITES_BASE_DOMAIN,
    ).toBe('weboria.fr');
  });

  it('réserve la mise en ligne gratuite au développement sans Stripe', () => {
    const stripe = { STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: 'whsec_x' };
    expect(validateApiEnv({ ...validEnv, ...stripe }).ONBOARDING_FREE_LAUNCH).toBe(false);
    expect(() =>
      validateApiEnv({ ...validEnv, ...stripe, ONBOARDING_FREE_LAUNCH: 'true' }),
    ).toThrow(/ONBOARDING_FREE_LAUNCH est réservé/);
    expect(() => validateApiEnv({ ...validEnv, STRIPE_SECRET_KEY: 'sk_test_x' })).toThrow(
      /vont ensemble/,
    );
  });

  it('accepte un annuaire SIRET désactivé (saisie manuelle)', () => {
    expect(validateApiEnv(validEnv).SIRET_LOOKUP_URL).toBe(
      'https://recherche-entreprises.api.gouv.fr',
    );
    expect(validateApiEnv({ ...validEnv, SIRET_LOOKUP_URL: '' }).SIRET_LOOKUP_URL).toBe('');
    expect(() => validateApiEnv({ ...validEnv, SIRET_LOOKUP_URL: 'pas une url' })).toThrow();
  });

  it('exige le registrar OVH et le proxy des sites en production, clés OVH ensemble', () => {
    expect(validateApiEnv(validEnv)).toMatchObject({
      DOMAINS_REGISTRAR: 'sandbox',
      DOMAIN_TLDS: ['fr', 'com'],
      DOMAIN_PRICE_CAP_CENTS: 1500,
    });
    expect(() => validateApiEnv({ ...validEnv, DOMAINS_REGISTRAR: 'ovh' })).toThrow(
      /OVH_APP_KEY est obligatoire/,
    );
    const production = {
      ...validEnv,
      NODE_ENV: 'production',
      STRIPE_SECRET_KEY: 'sk_live_test',
      STRIPE_WEBHOOK_SECRET: 'whsec_test',
      SITES_BASE_DOMAIN: 'weboria.fr',
      INTERNAL_API_TOKEN: 'x'.repeat(32),
      IP_HASH_SECRET: 'y'.repeat(32),
      PREVIEW_TOKEN_SECRET: 'z'.repeat(32),
      SITES_PREVIEW_URL: 'https://apercu.weboria.fr',
      TURNSTILE_SECRET_KEY: 'secret',
    };
    expect(() => validateApiEnv(production)).toThrow(/DOMAINS_REGISTRAR=ovh est obligatoire/);
    expect(() =>
      validateApiEnv({ ...production, ...PRODUCTION_DOMAINS, SITES_INGRESS_IPV4: undefined }),
    ).toThrow(/SITES_INGRESS_IPV4 et SITES_CNAME_TARGET sont obligatoires/);
    expect(validateApiEnv({ ...production, ...PRODUCTION_DOMAINS }).DOMAINS_REGISTRAR).toBe('ovh');
  });
});
