import { validateWorkerEnv } from './env';

describe('validateWorkerEnv', () => {
  it('échoue sans REDIS_URL', () => {
    expect(() =>
      validateWorkerEnv({ DATABASE_URL: 'postgresql://vitrio:vitrio@localhost:5432/vitrio' }),
    ).toThrow(/REDIS_URL/);
  });
});
