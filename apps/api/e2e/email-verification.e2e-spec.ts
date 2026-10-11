import { getQueueToken } from '@nestjs/bullmq';
import { NOTIFICATION_JOBS, QUEUES, sha256 } from '@vitrio/server-queues';
import type { MeResponse } from '@vitrio/shared-types';
import type { Queue } from 'bullmq';
import { createE2eApp, type E2eApp, ORIGIN, uniqueEmail } from './support';

describe('Confirmation de l’adresse e-mail (e2e)', () => {
  let e2e: E2eApp;

  beforeAll(async () => {
    e2e = await createE2eApp();
  });

  afterAll(async () => {
    await e2e.app.close();
  });

  it('demande la confirmation à l’inscription, puis confirme l’adresse avec le lien', async () => {
    const queue = e2e.app.get<Queue>(getQueueToken(QUEUES.notifications));
    const email = uniqueEmail('confirmation');
    const signup = await e2e
      .http()
      .post('/api/auth/signup')
      .set('Origin', ORIGIN)
      .send({ email, password: 'un-mot-de-passe-solide', firstName: 'Julie', lastName: 'Martin' })
      .expect(204);
    const cookie = signup.headers['set-cookie'] as unknown as string[];
    const user = await e2e.prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user.emailVerifiedAt).toBeNull();

    const jobs = await queue.getJobs(['waiting', 'delayed', 'prioritized', 'paused']);
    expect(
      jobs.some(
        (job) => job.name === NOTIFICATION_JOBS.emailVerification && job.data?.userId === user.id,
      ),
    ).toBe(true);
    const me = (await e2e.http().get('/api/auth/me').set('Cookie', cookie).expect(200))
      .body as MeResponse;
    expect(me.user.emailVerified).toBe(false);

    // Jeton normalement tiré par le worker (seul son hash est stocké).
    const token = 'jeton-de-confirmation-de-test-assez-long';
    await e2e.prisma.verificationToken.create({
      data: {
        userId: user.id,
        purpose: 'EMAIL_VERIFY',
        tokenHash: sha256(token),
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    const verify = (value: string) =>
      e2e.http().post('/api/auth/email/verify').set('Origin', ORIGIN).send({ token: value });
    await verify(token).expect(204);
    const after = (await e2e.http().get('/api/auth/me').set('Cookie', cookie).expect(200))
      .body as MeResponse;
    expect(after.user.emailVerified).toBe(true);
    // Usage unique, et jeton inconnu refusé.
    await verify(token).expect(400);
    await verify('jeton-inconnu-mais-de-bonne-longueur').expect(400);
  });

  it('refuse un lien expiré ou d’un autre usage', async () => {
    const email = uniqueEmail('confirmation-expiree');
    const user = await e2e.prisma.user.create({
      data: { email, firstName: 'A', lastName: 'B', passwordHash: null },
    });
    const expired = 'jeton-expire-de-confirmation-assez-long';
    const reset = 'jeton-de-reinitialisation-assez-long-aussi';
    await e2e.prisma.verificationToken.createMany({
      data: [
        {
          userId: user.id,
          purpose: 'EMAIL_VERIFY',
          tokenHash: sha256(expired),
          expiresAt: new Date(Date.now() - 1_000),
        },
        {
          userId: user.id,
          purpose: 'PASSWORD_RESET',
          tokenHash: sha256(reset),
          expiresAt: new Date(Date.now() + 60_000),
        },
      ],
    });
    for (const token of [expired, reset]) {
      await e2e
        .http()
        .post('/api/auth/email/verify')
        .set('Origin', ORIGIN)
        .send({ token })
        .expect(400);
    }
    expect(
      (await e2e.prisma.user.findUniqueOrThrow({ where: { id: user.id } })).emailVerifiedAt,
    ).toBeNull();
  });
});
