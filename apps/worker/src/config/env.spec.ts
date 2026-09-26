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
});
