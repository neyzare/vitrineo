import { PutObjectCommand, type S3Client } from '@aws-sdk/client-s3';
import { getQueueToken } from '@nestjs/bullmq';
import {
  NOTIFICATION_JOBS,
  PRIVACY_JOBS,
  privacyJobId,
  QUEUES,
  sha256,
} from '@weboria/server-queues';
import { STORAGE_KEYS } from '@weboria/server-storage';
import type {
  DataExportItem,
  MeResponse,
  SiteMembersResponse,
  SiteSettingsResponse,
} from '@weboria/shared-types';
import type { Queue } from 'bullmq';
import {
  createE2eApp,
  createSite,
  createUser,
  E2E_S3,
  type E2eApp,
  e2eStorage,
  login,
  ORIGIN,
  uniqueEmail,
} from './support';

const PASSWORD = 'un-mot-de-passe';

interface Owner {
  siteId: string;
  userId: string;
  email: string;
  cookie: string;
}

async function owner(e2e: E2eApp, label: string): Promise<Owner> {
  const email = uniqueEmail(label);
  const user = await createUser(e2e.prisma, email, PASSWORD);
  const { id } = await createSite(e2e.prisma, user.id, `Site ${label}`);
  return { siteId: id, userId: user.id, email, cookie: await login(e2e, email, PASSWORD) };
}

describe('Paramètres : notifications, profil et accès (e2e)', () => {
  let e2e: E2eApp;

  const send = (method: 'post' | 'patch' | 'delete', url: string, cookie: string) =>
    e2e.http()[method](url).set('Cookie', cookie).set('Origin', ORIGIN);

  beforeAll(async () => {
    e2e = await createE2eApp();
  });

  afterAll(async () => {
    await e2e.app.close();
  });

  it('lit les préférences par défaut et enregistre un changement partiel', async () => {
    const martin = await owner(e2e, 'reglages');
    const initial = (
      await e2e.http().get(`/api/sites/${martin.siteId}/settings`).set('Cookie', martin.cookie)
    ).body as SiteSettingsResponse;
    expect(initial).toMatchObject({
      leadRetentionMonths: 36,
      siteName: 'Site reglages',
      lastExport: null,
      notifications: { emailOnLead: true, weeklyDigest: true, followUpDelayMinutes: 120 },
    });

    const updated = await send('patch', `/api/sites/${martin.siteId}/settings`, martin.cookie)
      .send({
        notifications: { weeklyDigest: false, followUpDelayMinutes: 60 },
        leadRetentionMonths: 12,
      })
      .expect(200);
    expect(updated.body).toMatchObject({
      leadRetentionMonths: 12,
      notifications: { emailOnLead: true, weeklyDigest: false, followUpDelayMinutes: 60 },
    });
    expect(
      await e2e.prisma.notificationSettings.findUniqueOrThrow({ where: { siteId: martin.siteId } }),
    ).toMatchObject({ weeklyDigest: false, followUpDelayMinutes: 60, monthlyReport: true });

    // Valeurs hors liste refusées (la contrainte en base est un filet).
    await send('patch', `/api/sites/${martin.siteId}/settings`, martin.cookie)
      .send({ leadRetentionMonths: 120 })
      .expect(400);
    await send('patch', `/api/sites/${martin.siteId}/settings`, martin.cookie)
      .send({ notifications: { followUpDelayMinutes: 7 } })
      .expect(400);
  });

  it('modifie le profil du compte connecté', async () => {
    const martin = await owner(e2e, 'profil');
    const response = await send('patch', '/api/account/profile', martin.cookie)
      .send({ firstName: ' Julien ', lastName: 'Martin', phone: '06 12 34 56 78' })
      .expect(200);
    expect(response.body).toMatchObject({ firstName: 'Julien', phone: '06 12 34 56 78' });
    const me = (await e2e.http().get('/api/auth/me').set('Cookie', martin.cookie))
      .body as MeResponse;
    expect(me.user).toMatchObject({
      firstName: 'Julien',
      lastName: 'Martin',
      phone: '06 12 34 56 78',
    });

    await send('patch', '/api/account/profile', martin.cookie)
      .send({ firstName: 'Julien', lastName: 'Martin', phone: '' })
      .expect(200);
    expect(
      (await e2e.prisma.user.findUniqueOrThrow({ where: { id: martin.userId } })).phone,
    ).toBeNull();
    await send('patch', '/api/account/profile', martin.cookie)
      .send({ firstName: 'Julien', lastName: 'Martin', phone: 'pas un numéro' })
      .expect(400);
  });

  it('invite un collaborateur, qui accepte avec la bonne adresse', async () => {
    const queue = e2e.app.get<Queue>(getQueueToken(QUEUES.notifications));
    const martin = await owner(e2e, 'acces');
    const inviteeEmail = uniqueEmail('collaborateur');

    const invited = await send('post', `/api/sites/${martin.siteId}/invitations`, martin.cookie)
      .send({ email: inviteeEmail.toUpperCase(), role: 'EDITOR' })
      .expect(201);
    expect(invited.body).toMatchObject({ email: inviteeEmail, role: 'EDITOR' });
    const jobs = await queue.getJobs(['waiting', 'delayed', 'prioritized']);
    expect(jobs.find((job) => job.data.invitationId === invited.body.id)?.name).toBe(
      NOTIFICATION_JOBS.siteInvitation,
    );

    // Comme le worker : le vrai jeton n'existe que dans l'e-mail.
    const token = `jeton-invitation-${Date.now()}-abcdefghijkl`;
    await e2e.prisma.siteInvitation.update({
      where: { id: invited.body.id },
      data: { tokenHash: sha256(token) },
    });

    const preview = await e2e
      .http()
      .post('/api/invitations/preview')
      .set('Origin', ORIGIN)
      .send({ token })
      .expect(200);
    expect(preview.body).toEqual({
      siteName: 'Site acces',
      email: inviteeEmail,
      role: 'EDITOR',
      invitedBy: 'Test E2E',
    });

    // Un autre compte ne peut pas utiliser le lien.
    const stranger = await owner(e2e, 'intrus');
    const refused = await send('post', '/api/invitations/accept', stranger.cookie)
      .send({ token })
      .expect(403);
    expect(refused.body.code).toBe('INVITATION_EMAIL_MISMATCH');

    await createUser(e2e.prisma, inviteeEmail, PASSWORD);
    const inviteeCookie = await login(e2e, inviteeEmail, PASSWORD);
    const accepted = await send('post', '/api/invitations/accept', inviteeCookie)
      .send({ token })
      .expect(201);
    expect(accepted.body).toEqual({ siteId: martin.siteId });
    // Usage unique.
    await send('post', '/api/invitations/accept', inviteeCookie).send({ token }).expect(404);
    await e2e
      .http()
      .post('/api/invitations/preview')
      .set('Origin', ORIGIN)
      .send({ token })
      .expect(404);

    // Le collaborateur voit le site, mais pas les paramètres ni les accès.
    const me = (await e2e.http().get('/api/auth/me').set('Cookie', inviteeCookie))
      .body as MeResponse;
    expect(me.sites).toEqual([expect.objectContaining({ id: martin.siteId, role: 'EDITOR' })]);
    await e2e
      .http()
      .get(`/api/sites/${martin.siteId}/settings`)
      .set('Cookie', inviteeCookie)
      .expect(403);
    await e2e
      .http()
      .get(`/api/sites/${martin.siteId}/members`)
      .set('Cookie', inviteeCookie)
      .expect(403);

    const members = (
      await e2e.http().get(`/api/sites/${martin.siteId}/members`).set('Cookie', martin.cookie)
    ).body as SiteMembersResponse;
    expect(members.invitations).toEqual([]);
    expect(members.members).toEqual([
      expect.objectContaining({ email: martin.email, role: 'OWNER', isMe: true }),
      expect.objectContaining({ email: inviteeEmail, role: 'EDITOR', isMe: false }),
    ]);

    const invitee = members.members[1];
    await send(
      'delete',
      `/api/sites/${martin.siteId}/members/${martin.userId}`,
      martin.cookie,
    ).expect(400);
    await send(
      'delete',
      `/api/sites/${martin.siteId}/members/${invitee?.userId}`,
      martin.cookie,
    ).expect(204);
    await e2e.http().get(`/api/sites/${martin.siteId}`).set('Cookie', inviteeCookie).expect(404);
  });

  it('limite les invitations par jour, même annulées aussitôt', async () => {
    const martin = await owner(e2e, 'invitations-quota');
    const invite = () =>
      send('post', `/api/sites/${martin.siteId}/invitations`, martin.cookie).send({
        email: uniqueEmail('quota'),
        role: 'EDITOR',
      });
    for (let i = 0; i < 20; i++) {
      const { body } = await invite().expect(201);
      await send(
        'delete',
        `/api/sites/${martin.siteId}/invitations/${body.id}`,
        martin.cookie,
      ).expect(204);
    }
    await invite().expect(429);
  });

  it('code de transfert d’un domaine : mot de passe redemandé, essais limités', async () => {
    const martin = await owner(e2e, 'transfert');
    const url = `/api/sites/${martin.siteId}/domains/${crypto.randomUUID()}/transfer-code`;
    await send('post', url, martin.cookie).send({}).expect(403);
    // Bon mot de passe : la demande passe, le domaine n'existe pas.
    await send('post', url, martin.cookie).send({ password: PASSWORD }).expect(404);
    for (let i = 0; i < 5; i++) {
      await send('post', url, martin.cookie).send({ password: 'faux' }).expect(403);
    }
    await send('post', url, martin.cookie).send({ password: PASSWORD }).expect(429);
  });

  it('refuse un membre existant, isole les invitations et ignore les liens expirés', async () => {
    const martin = await owner(e2e, 'acces-a');
    const other = await owner(e2e, 'acces-b');

    await send('post', `/api/sites/${martin.siteId}/invitations`, martin.cookie)
      .send({ email: martin.email, role: 'EDITOR' })
      .expect(409);

    // Le propriétaire reste celui qui a créé le site : on n'invite que des collaborateurs.
    await send('post', `/api/sites/${martin.siteId}/invitations`, martin.cookie)
      .send({ email: uniqueEmail('invite'), role: 'OWNER' })
      .expect(400);
    const invited = await send('post', `/api/sites/${martin.siteId}/invitations`, martin.cookie)
      .send({ email: uniqueEmail('invite'), role: 'EDITOR' })
      .expect(201);
    await send(
      'delete',
      `/api/sites/${other.siteId}/invitations/${invited.body.id}`,
      other.cookie,
    ).expect(404);
    await send(
      'delete',
      `/api/sites/${other.siteId}/members/${martin.userId}`,
      other.cookie,
    ).expect(404);

    const token = `jeton-expire-${Date.now()}-abcdefghijklmnop`;
    await e2e.prisma.siteInvitation.update({
      where: { id: invited.body.id },
      data: { tokenHash: sha256(token), expiresAt: new Date(Date.now() - 1000) },
    });
    await e2e
      .http()
      .post('/api/invitations/preview')
      .set('Origin', ORIGIN)
      .send({ token })
      .expect(404);

    await send(
      'delete',
      `/api/sites/${martin.siteId}/invitations/${invited.body.id}`,
      martin.cookie,
    ).expect(204);
    expect(await e2e.prisma.siteInvitation.count({ where: { id: invited.body.id } })).toBe(0);
  });

  it('refuse l’export sans stockage configuré', async () => {
    const martin = await owner(e2e, 'export-sans-s3');
    await send('post', `/api/sites/${martin.siteId}/exports`, martin.cookie).expect(503);
  });

  it('compte Google seul : suppression après une connexion récente uniquement', async () => {
    const martin = await owner(e2e, 'suppression-google');
    // Compte sans mot de passe (Google) : la session doit dater de moins de 15 minutes.
    await e2e.prisma.user.update({ where: { id: martin.userId }, data: { passwordHash: null } });
    await e2e.prisma.session.updateMany({
      where: { userId: martin.userId },
      data: { createdAt: new Date(Date.now() - 60 * 60_000) },
    });
    const stale = await send('post', `/api/sites/${martin.siteId}/deletion`, martin.cookie)
      .send({ confirmation: 'site suppression-google' })
      .expect(403);
    expect(stale.body.code).toBe('REAUTH_REQUIRED');
    await e2e.prisma.session.updateMany({
      where: { userId: martin.userId },
      data: { createdAt: new Date() },
    });
    await send('post', `/api/sites/${martin.siteId}/deletion`, martin.cookie)
      .send({ confirmation: 'site suppression-google' })
      .expect(202);
  });

  it('ferme le site à la demande de suppression et met la suppression en file', async () => {
    const queue = e2e.app.get<Queue>(getQueueToken(QUEUES.privacy));
    const martin = await owner(e2e, 'suppression');

    await send('post', `/api/sites/${martin.siteId}/deletion`, martin.cookie)
      .send({ confirmation: 'Autre nom', password: PASSWORD })
      .expect(400);
    // Nouvelle authentification : une session volée ne suffit pas à supprimer le compte.
    for (const password of [undefined, 'mauvais-mot-de-passe']) {
      await send('post', `/api/sites/${martin.siteId}/deletion`, martin.cookie)
        .send({ confirmation: 'site suppression', ...(password ? { password } : {}) })
        .expect(403);
    }
    expect((await e2e.prisma.site.findUniqueOrThrow({ where: { id: martin.siteId } })).status).toBe(
      'ACTIVE',
    );

    await send('post', `/api/sites/${martin.siteId}/deletion`, martin.cookie)
      .send({ confirmation: '  site   SUPPRESSION ', password: PASSWORD })
      .expect(202);
    const site = await e2e.prisma.site.findUniqueOrThrow({ where: { id: martin.siteId } });
    expect(site.status).toBe('CLOSED');
    expect(site.deletionRequestedAt).toBeInstanceOf(Date);

    const job = await queue.getJob(privacyJobId.deleteSite(martin.siteId));
    expect(job?.name).toBe(PRIVACY_JOBS.deleteSite);
    expect(job?.data).toEqual({ siteId: martin.siteId });

    // Hors ligne et invisible du tableau de bord dès la réponse.
    await e2e.http().get(`/api/sites/${martin.siteId}`).set('Cookie', martin.cookie).expect(404);
    const me = (await e2e.http().get('/api/auth/me').set('Cookie', martin.cookie))
      .body as MeResponse;
    expect(me.sites).toEqual([]);
  });

  it('ne laisse rien de sensible à un collaborateur ni à un second propriétaire', async () => {
    const martin = await owner(e2e, 'roles');
    const editorEmail = uniqueEmail('editeur');
    const editor = await createUser(e2e.prisma, editorEmail, PASSWORD);
    await e2e.prisma.siteMember.create({
      data: { siteId: martin.siteId, userId: editor.id, role: 'EDITOR' },
    });
    const editorCookie = await login(e2e, editorEmail, PASSWORD);
    const site = `/api/sites/${martin.siteId}`;
    const exportRow = await e2e.prisma.dataExport.create({
      data: {
        siteId: martin.siteId,
        status: 'READY',
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });

    await send('post', `${site}/deletion`, editorCookie)
      .send({ confirmation: 'Site roles' })
      .expect(403);
    await send('post', `${site}/exports`, editorCookie).expect(403);
    await send('patch', `${site}/settings`, editorCookie)
      .send({ leadRetentionMonths: 6 })
      .expect(403);
    await send('post', `${site}/invitations`, editorCookie)
      .send({ email: uniqueEmail('x'), role: 'EDITOR' })
      .expect(403);
    await send('delete', `${site}/members/${martin.userId}`, editorCookie).expect(403);
    await e2e
      .http()
      .get(`${site}/exports/${exportRow.id}/download`)
      .set('Cookie', editorCookie)
      .expect(403);

    // Un second propriétaire ne peut pas retirer le premier.
    const secondEmail = uniqueEmail('second');
    const second = await createUser(e2e.prisma, secondEmail, PASSWORD);
    await e2e.prisma.siteMember.create({
      data: { siteId: martin.siteId, userId: second.id, role: 'OWNER' },
    });
    const secondCookie = await login(e2e, secondEmail, PASSWORD);
    await send('delete', `${site}/members/${martin.userId}`, secondCookie).expect(404);
    expect(
      await e2e.prisma.siteMember.count({
        where: { siteId: martin.siteId, userId: martin.userId },
      }),
    ).toBe(1);
  });

  it('refuse l’invitation d’un site fermé et la suppression pendant un export', async () => {
    const martin = await owner(e2e, 'ferme');
    await e2e.prisma.siteInvitation.create({
      data: {
        siteId: martin.siteId,
        email: uniqueEmail('tardif'),
        tokenHash: sha256(`jeton-ferme-${martin.siteId}`),
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });
    const pending = await e2e.prisma.dataExport.create({ data: { siteId: martin.siteId } });

    const refused = await send('post', `/api/sites/${martin.siteId}/deletion`, martin.cookie)
      .send({ confirmation: 'Site ferme', password: PASSWORD })
      .expect(409);
    expect(refused.body.code).toBe('DELETION_EXPORT_PENDING');

    await e2e.prisma.dataExport.update({ where: { id: pending.id }, data: { status: 'READY' } });
    await send('post', `/api/sites/${martin.siteId}/deletion`, martin.cookie)
      .send({ confirmation: 'Site ferme', password: PASSWORD })
      .expect(202);
    await e2e
      .http()
      .post('/api/invitations/preview')
      .set('Origin', ORIGIN)
      .send({ token: `jeton-ferme-${martin.siteId}` })
      .expect(404);
  });
});

describe('Export des données, avec stockage S3 (e2e)', () => {
  let e2e: E2eApp;
  let s3: S3Client | null = null;

  beforeAll(async () => {
    // En local sans RustFS : ces tests sont ignorés.
    s3 = await e2eStorage();
    if (s3) e2e = await createE2eApp(E2E_S3);
  }, 60_000);

  afterAll(async () => {
    await e2e?.app.close();
  });

  it('met l’export en file, puis sert l’archive au seul propriétaire du site', async (context) => {
    if (!s3) return context.skip();
    const queue = e2e.app.get<Queue>(getQueueToken(QUEUES.privacy));
    const martin = await owner(e2e, 'export');
    const other = await owner(e2e, 'export-autre');
    const post = (who: Owner) =>
      e2e
        .http()
        .post(`/api/sites/${who.siteId}/exports`)
        .set('Cookie', who.cookie)
        .set('Origin', ORIGIN);

    const created = (await post(martin).expect(202)).body as DataExportItem;
    expect(created).toMatchObject({ status: 'PENDING', size: null });
    expect((await queue.getJob(privacyJobId.exportData(created.id)))?.data).toEqual({
      siteId: martin.siteId,
      exportId: created.id,
    });
    expect((await post(martin).expect(409)).body.code).toBe('EXPORT_PENDING');

    // Comme le worker : archive déposée dans le stockage privé, export prêt.
    const archive = Buffer.from('PK\u0005\u0006' + '\u0000'.repeat(18), 'binary');
    await s3.send(
      new PutObjectCommand({
        Bucket: E2E_S3.S3_BUCKET,
        Key: STORAGE_KEYS.dataExport(martin.siteId, created.id),
        Body: archive,
        ContentType: 'application/zip',
      }),
    );
    await e2e.prisma.dataExport.update({
      where: { id: created.id },
      data: { status: 'READY', size: archive.length, expiresAt: new Date(Date.now() + 86_400_000) },
    });

    const settings = (
      await e2e.http().get(`/api/sites/${martin.siteId}/settings`).set('Cookie', martin.cookie)
    ).body as SiteSettingsResponse;
    expect(settings.lastExport).toMatchObject({
      id: created.id,
      status: 'READY',
      size: archive.length,
    });

    const download = await e2e
      .http()
      .get(`/api/sites/${martin.siteId}/exports/${created.id}/download`)
      .set('Cookie', martin.cookie)
      .buffer(true)
      .parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => done(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(download.headers['content-type']).toBe('application/zip');
    expect(download.headers['content-disposition']).toMatch(
      /^attachment; filename="weboria-donnees-/,
    );
    expect(download.headers['cache-control']).toBe('private, no-store');
    expect(Buffer.compare(download.body as Buffer, archive)).toBe(0);

    // Un autre site ne lit jamais l'archive, même avec son identifiant.
    await e2e
      .http()
      .get(`/api/sites/${other.siteId}/exports/${created.id}/download`)
      .set('Cookie', other.cookie)
      .expect(404);
    await e2e
      .http()
      .get(`/api/sites/${martin.siteId}/exports/${created.id}/download`)
      .set('Cookie', other.cookie)
      .expect(404);

    // Expirée : plus servie.
    await e2e.prisma.dataExport.update({
      where: { id: created.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await e2e
      .http()
      .get(`/api/sites/${martin.siteId}/exports/${created.id}/download`)
      .set('Cookie', martin.cookie)
      .expect(404);
  });
});
