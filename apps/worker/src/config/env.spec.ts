import { validateWorkerEnv } from './env';

const validEnv = {
  DATABASE_URL: 'postgresql://vitrio:vitrio@localhost:5433/vitrio',
  REDIS_URL: 'redis://localhost:6379',
  APP_URL: 'http://localhost:4200',
  SMTP_HOST: 'localhost',
  SMTP_PORT: '1025',
  MAIL_FROM: 'Weboria <bonjour@weboria.local>',
};

describe('validateWorkerEnv', () => {
  it('accepte une configuration complète', () => {
    expect(validateWorkerEnv(validEnv)).toMatchObject({ SMTP_PORT: 1025 });
  });

  it('traite une variable vide comme non définie (docker compose, Coolify)', () => {
    expect(
      validateWorkerEnv({
        ...validEnv,
        ANTHROPIC_MODEL: '',
        BREVO_SMS_SENDER: '',
        CDN_PROVIDER: '',
      }),
    ).toMatchObject({ ANTHROPIC_MODEL: 'claude-sonnet-5', CDN_PROVIDER: 'log' });
  });

  it('exige les identifiants Cloudflare avec CDN_PROVIDER=cloudflare', () => {
    expect(() => validateWorkerEnv({ ...validEnv, CDN_PROVIDER: 'cloudflare' })).toThrow(
      /CLOUDFLARE_API_TOKEN/,
    );
  });

  it('échoue sans REDIS_URL', () => {
    expect(() => validateWorkerEnv({ ...validEnv, REDIS_URL: undefined })).toThrow(/REDIS_URL/);
  });

  it('échoue sans configuration SMTP', () => {
    expect(() => validateWorkerEnv({ ...validEnv, SMTP_HOST: undefined })).toThrow(/SMTP_HOST/);
  });

  it('exige Stripe et l’API interne en production (inscriptions payées)', () => {
    const production = {
      ...validEnv,
      NODE_ENV: 'production',
      TOKEN_ENCRYPTION_KEY: 'k'.repeat(44),
      DOMAINS_REGISTRAR: 'ovh',
      OVH_APP_KEY: 'ak',
      OVH_APP_SECRET: 'as',
      OVH_CONSUMER_KEY: 'ck',
      SITES_INGRESS_IPV4: '203.0.113.10',
      SITES_CNAME_TARGET: 'sites.weboria.fr',
    };
    expect(() => validateWorkerEnv(production)).toThrow(/STRIPE_SECRET_KEY est obligatoire/);
    const complete = validateWorkerEnv({
      ...production,
      STRIPE_SECRET_KEY: 'sk_live_x',
      INTERNAL_API_URL: 'http://api:3000/api',
      INTERNAL_API_TOKEN: 'x'.repeat(32),
    });
    expect(complete.INTERNAL_API_URL).toBe('http://api:3000/api');
    expect(validateWorkerEnv(validEnv).INTERNAL_API_URL).toBe('http://localhost:3000/api');
  });

  it('exige le registrar OVH en production, bac à sable par défaut en développement', () => {
    expect(validateWorkerEnv(validEnv).DOMAINS_REGISTRAR).toBe('sandbox');
    expect(() =>
      validateWorkerEnv({
        ...validEnv,
        NODE_ENV: 'production',
        TOKEN_ENCRYPTION_KEY: 'k'.repeat(44),
      }),
    ).toThrow(/DOMAINS_REGISTRAR=ovh est obligatoire/);
  });
});
