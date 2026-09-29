import { validateWorkerEnv } from './env';

const validEnv = {
  DATABASE_URL: 'postgresql://vitrio:vitrio@localhost:5433/vitrio',
  REDIS_URL: 'redis://localhost:6379',
  APP_URL: 'http://localhost:4200',
  SMTP_HOST: 'localhost',
  SMTP_PORT: '1025',
  MAIL_FROM: 'Vitrio <bonjour@vitrio.local>',
};

describe('validateWorkerEnv', () => {
  it('accepte une configuration complète', () => {
    expect(validateWorkerEnv(validEnv)).toMatchObject({ SMTP_PORT: 1025 });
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
});
