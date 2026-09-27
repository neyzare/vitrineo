import type Redis from 'ioredis';
import { REDIS } from '../src/common/redis.module';
import { createE2eApp, type E2eApp, ORIGIN, uniqueEmail } from './support';

describe('Limitation de débit sur /auth (e2e)', () => {
  let e2e: E2eApp;

  beforeAll(async () => {
    // Fichier isolé : sa limite basse n'influence pas les autres suites.
    e2e = await createE2eApp({ AUTH_RATE_LIMIT_PER_MINUTE: '3' });
    // Repart de compteurs vides (les autres suites ont appelé les mêmes routes).
    await e2e.app.get<Redis>(REDIS).flushdb();
  });

  afterAll(async () => {
    await e2e.app.close();
  });

  it('renvoie 429 au-delà de la limite par IP', async () => {
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 4; attempt++) {
      const response = await e2e
        .http()
        .post('/api/auth/login')
        .set('Origin', ORIGIN)
        .send({ email: uniqueEmail('rate'), password: 'un-mot-de-passe' });
      statuses.push(response.status);
    }

    expect(statuses).toEqual([401, 401, 401, 429]);
  });
});
