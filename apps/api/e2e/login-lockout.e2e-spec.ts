import { createE2eApp, createUser, type E2eApp, ORIGIN, uniqueEmail } from './support';

/**
 * Blocage de la connexion : par e-mail et réseau, avec un plafond plus haut par e-mail. Un
 * tiers qui multiplie les mauvais mots de passe ne bloque pas le client depuis son réseau.
 */
describe('Blocage des connexions (e2e)', () => {
  let e2e: E2eApp;

  beforeAll(async () => {
    // Derrière un proxy (Caddy) : l'IP du client vient de X-Forwarded-For.
    e2e = await createE2eApp({
      TRUST_PROXY_HOPS: '1',
      LOGIN_FAILURES_LIMIT: '3',
      LOGIN_FAILURES_LIMIT_PER_EMAIL: '8',
    });
  });

  afterAll(async () => {
    await e2e.app.close();
  });

  const login = (email: string, password: string, ip: string) =>
    e2e
      .http()
      .post('/api/auth/login')
      .set('Origin', ORIGIN)
      .set('X-Forwarded-For', ip)
      .send({ email, password });

  it('bloque le réseau de l’attaquant, pas celui du client', async () => {
    const email = uniqueEmail('lockout');
    await createUser(e2e.prisma, email, 'le-bon-mot-de-passe');
    for (let attempt = 0; attempt < 3; attempt++) {
      await login(email, 'faux', '198.51.100.7').expect(401);
    }
    // L'attaquant est bloqué, même avec le bon mot de passe…
    await login(email, 'le-bon-mot-de-passe', '198.51.100.7').expect(429);
    // … le client, depuis son propre réseau, se connecte.
    await login(email, 'le-bon-mot-de-passe', '203.0.113.20').expect(204);
  });

  it('plafonne une force brute répartie sur plusieurs réseaux', async () => {
    const email = uniqueEmail('lockout-reparti');
    await createUser(e2e.prisma, email, 'le-bon-mot-de-passe');
    for (let attempt = 0; attempt < 8; attempt++) {
      await login(email, 'faux', `192.0.2.${attempt + 1}`).expect(401);
    }
    await login(email, 'le-bon-mot-de-passe', '192.0.2.200').expect(429);
  });
});
