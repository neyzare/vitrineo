import { validateApiEnv } from './env';

const validEnv = {
  DATABASE_URL: 'postgresql://vitrio:vitrio@localhost:5432/vitrio',
  REDIS_URL: 'redis://localhost:6379',
  APP_URL: 'http://localhost:4200',
};

describe('validateApiEnv', () => {
  it('applique les valeurs par défaut', () => {
    expect(validateApiEnv(validEnv)).toMatchObject({ NODE_ENV: 'development', PORT: 3000 });
  });

  it('échoue si une variable obligatoire manque', () => {
    expect(() => validateApiEnv({ ...validEnv, DATABASE_URL: undefined })).toThrow(
      /Configuration invalide/,
    );
  });
});
