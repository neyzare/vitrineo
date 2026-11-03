import { getQueueToken } from '@nestjs/bullmq';
import { NOTIFICATION_JOBS, QUEUES, generateOpaqueToken, sha256 } from '@weboria/server-queues';
import type { MeResponse } from '@weboria/shared-types';
import { type Queue, Worker } from 'bullmq';
import {
  createE2eApp,
  createUser,
  type E2eApp,
  login,
  ORIGIN,
  SESSION_COOKIE,
  sessionCookie,
  uniqueEmail,
} from './support';

describe('Authentification (e2e)', () => {
  let e2e: E2eApp;

  beforeAll(async () => {
    e2e = await createE2eApp();
  });

  afterAll(async () => {
    await e2e.app.close();
  });

  it('inscrit un utilisateur avec un cookie de session httpOnly et SameSite=Lax', async () => {
    const email = uniqueEmail('signup');
    const response = await e2e
      .http()
      .post('/api/auth/signup')
      .set('Origin', ORIGIN)
      .send({
        email: `  ${email.toUpperCase()} `,
        password: 'un-mot-de-passe',
        firstName: 'Léa',
        lastName: 'Fontaine',
      })
      .expect(204);

    const setCookie = String(response.headers['set-cookie']);
    expect(setCookie).toContain(`${SESSION_COOKIE}=`);
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=Lax/i);

    const me = await e2e
      .http()
      .get('/api/auth/me')
      .set('Cookie', sessionCookie(response.headers['set-cookie']))
      .expect(200);
    const body = me.body as MeResponse;
    expect(body.user.email).toBe(email);
    expect(body.user).not.toHaveProperty('passwordHash');
    expect(body.sites).toEqual([]);
  });

  it('refuse une inscription en double, un mot de passe trop court et les champs inconnus', async () => {
    const email = uniqueEmail('dup');
    await createUser(e2e.prisma, email, 'un-mot-de-passe');
    const base = { email, password: 'un-mot-de-passe', firstName: 'A', lastName: 'B' };

    await e2e.http().post('/api/auth/signup').set('Origin', ORIGIN).send(base).expect(409);
    await e2e
      .http()
      .post('/api/auth/signup')
      .set('Origin', ORIGIN)
      .send({ ...base, email: uniqueEmail('short'), password: 'court' })
      .expect(400);
    await e2e
      .http()
      .post('/api/auth/signup')
      .set('Origin', ORIGIN)
      .send({ ...base, email: uniqueEmail('extra'), role: 'OWNER' })
      .expect(400);
  });

  it('exige une session sur les routes protégées et interdit la mise en cache', async () => {
    const response = await e2e.http().get('/api/auth/me').expect(401);
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('répond pareil pour un e-mail inconnu et un mauvais mot de passe', async () => {
    const email = uniqueEmail('login');
    await createUser(e2e.prisma, email, 'le-bon-mot-de-passe');

    const unknown = await e2e
      .http()
      .post('/api/auth/login')
      .set('Origin', ORIGIN)
      .send({ email: uniqueEmail('inconnu'), password: 'le-bon-mot-de-passe' })
      .expect(401);
    const wrong = await e2e
      .http()
      .post('/api/auth/login')
      .set('Origin', ORIGIN)
      .send({ email, password: 'pas-le-bon' })
      .expect(401);
    expect(unknown.body.message).toBe(wrong.body.message);

    const cookie = await login(e2e, email, 'le-bon-mot-de-passe');
    await e2e.http().get('/api/auth/me').set('Cookie', cookie).expect(200);
  });

  it('révoque la session à la déconnexion', async () => {
    const email = uniqueEmail('logout');
    await createUser(e2e.prisma, email, 'un-mot-de-passe');
    const cookie = await login(e2e, email, 'un-mot-de-passe');

    await e2e
      .http()
      .post('/api/auth/logout')
      .set('Origin', ORIGIN)
      .set('Cookie', cookie)
      .expect(204);
    await e2e.http().get('/api/auth/me').set('Cookie', cookie).expect(401);
    // Idempotente : sans session, toujours 204.
    await e2e.http().post('/api/auth/logout').set('Origin', ORIGIN).expect(204);
  });

  it('refuse les requêtes qui modifient sans la bonne origine (CSRF)', async () => {
    const body = { email: uniqueEmail('csrf'), password: 'un-mot-de-passe' };

    await e2e.http().post('/api/auth/login').send(body).expect(403);
    await e2e
      .http()
      .post('/api/auth/login')
      .set('Origin', 'https://pirate.example')
      .send(body)
      .expect(403);
    await e2e
      .http()
      .post('/api/auth/login')
      .set('Origin', 'http://localhost:4200.pirate.example')
      .send(body)
      .expect(403);
  });

  it('bloque les connexions après trop d’échecs pour un même e-mail', async () => {
    const email = uniqueEmail('bruteforce');
    await createUser(e2e.prisma, email, 'le-bon-mot-de-passe');

    for (let attempt = 0; attempt < 5; attempt++) {
      await e2e
        .http()
        .post('/api/auth/login')
        .set('Origin', ORIGIN)
        .send({ email, password: 'faux' })
        .expect(401);
    }
    await e2e
      .http()
      .post('/api/auth/login')
      .set('Origin', ORIGIN)
      .send({ email, password: 'le-bon-mot-de-passe' })
      .expect(429);
  });

  it('met en file la seule adresse e-mail, que le compte existe ou non', async () => {
    const queue = e2e.app.get<Queue>(getQueueToken(QUEUES.notifications));
    const email = uniqueEmail('forgot');
    await createUser(e2e.prisma, email, 'un-mot-de-passe');

    await e2e
      .http()
      .post('/api/auth/password/forgot')
      .set('Origin', ORIGIN)
      .send({ email })
      .expect(204);
    await e2e
      .http()
      .post('/api/auth/password/forgot')
      .set('Origin', ORIGIN)
      .send({ email: uniqueEmail('personne') })
      .expect(204);

    const jobs = await queue.getJobs(['waiting', 'delayed', 'prioritized']);
    const job = jobs.find((candidate) => candidate.data.email === email);
    expect(job?.name).toBe(NOTIFICATION_JOBS.passwordReset);
    expect(job?.data).toEqual({ email });

    // Même après le traitement du job (comme par le worker), une nouvelle demande dans les
    // 5 minutes n'envoie pas de second e-mail.
    const worker = new Worker(QUEUES.notifications, async () => undefined, {
      connection: { url: process.env['REDIS_URL'] },
    });
    await new Promise<void>((resolve) =>
      worker.on('completed', (done) => done.id === job?.id && resolve()),
    );
    await worker.close();
    expect(await queue.getJob(job?.id ?? '')).toBeUndefined();
    await e2e
      .http()
      .post('/api/auth/password/forgot')
      .set('Origin', ORIGIN)
      .send({ email })
      .expect(204);
    const again = await queue.getJobs(['waiting', 'delayed', 'prioritized']);
    expect(again.filter((candidate) => candidate.data.email === email)).toHaveLength(0);
  });

  it('réinitialise le mot de passe avec un jeton à usage unique et révoque les sessions', async () => {
    const email = uniqueEmail('reset');
    const user = await createUser(e2e.prisma, email, 'ancien-mot-de-passe');
    const oldSession = await login(e2e, email, 'ancien-mot-de-passe');

    // Ce que fait le worker : jeton en clair dans l'e-mail, hash en base.
    const token = generateOpaqueToken();
    await e2e.prisma.verificationToken.create({
      data: {
        userId: user.id,
        purpose: 'PASSWORD_RESET',
        tokenHash: sha256(token),
        expiresAt: new Date(Date.now() + 60_000),
      },
    });

    await e2e
      .http()
      .post('/api/auth/password/reset')
      .set('Origin', ORIGIN)
      .send({ token, password: 'nouveau-mot-de-passe' })
      .expect(204);

    await e2e.http().get('/api/auth/me').set('Cookie', oldSession).expect(401);
    await login(e2e, email, 'nouveau-mot-de-passe');
    await e2e
      .http()
      .post('/api/auth/password/reset')
      .set('Origin', ORIGIN)
      .send({ token, password: 'encore-un-autre' })
      .expect(400);
  });

  it('refuse un jeton de réinitialisation expiré', async () => {
    const user = await createUser(e2e.prisma, uniqueEmail('expired'), 'un-mot-de-passe');
    const token = generateOpaqueToken();
    await e2e.prisma.verificationToken.create({
      data: {
        userId: user.id,
        purpose: 'PASSWORD_RESET',
        tokenHash: sha256(token),
        expiresAt: new Date(Date.now() - 1_000),
      },
    });

    await e2e
      .http()
      .post('/api/auth/password/reset')
      .set('Origin', ORIGIN)
      .send({ token, password: 'nouveau-mot-de-passe' })
      .expect(400);
  });

  it('masque Google quand il n’est pas configuré', async () => {
    const config = await e2e.http().get('/api/auth/config').expect(200);
    expect(config.body).toEqual({ googleEnabled: false });
    await e2e.http().get('/api/auth/google').expect(404);
  });
});
