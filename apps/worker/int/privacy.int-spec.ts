import {
  CreateBucketCommand,
  GetObjectCommand,
  HeadBucketCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  type S3Client,
} from '@aws-sdk/client-s3';
import type { ConfigService } from '@nestjs/config';
import { PrismaService } from '@weboria/server-prisma';
import type { Stripe } from '@weboria/server-stripe';
import { createS3Client, STORAGE_KEYS, type StorageConfig } from '@weboria/server-storage';
import { strFromU8, unzipSync } from 'fflate';
import type { WorkerEnv } from '../src/config/env';
import type { WorkerStorage } from '../src/media/media-processing.service';
import type { MailerService, OutgoingMail } from '../src/notifications/mailer.service';
import { DataExportService } from '../src/privacy/data-export.service';
import { PrivacyMaintenanceService } from '../src/privacy/privacy-maintenance.service';
import { SiteDeletionService } from '../src/privacy/site-deletion.service';
import type { SiteCachePurgeService } from '../src/sites/site-cache-purge.service';
import { INT_ENV } from './int-env';

const DAY_MS = 86_400_000;

/** Stockage S3 des tests (RustFS local ou service de la CI), bucket propre au worker. */
const STORAGE: StorageConfig = {
  endpoint: process.env['E2E_S3_ENDPOINT'] ?? 'http://localhost:9100',
  region: 'us-east-1',
  bucket: 'weboria-worker-int',
  accessKeyId: process.env['E2E_S3_ACCESS_KEY_ID'] ?? 'weboria',
  secretAccessKey: process.env['E2E_S3_SECRET_ACCESS_KEY'] ?? 'vitrio-local-secret',
  forcePathStyle: true,
  publicUrl: 'https://media.example.test/weboria-worker-int',
};

/**
 * Bucket prêt, ou `null` en local sans RustFS (tests ignorés). En CI (`E2E_S3_ENDPOINT`), le
 * service peut démarrer après les tests : réessaie 30 s, et l'échec est une erreur.
 */
async function storageOrNull(): Promise<S3Client | null> {
  const s3 = createS3Client(STORAGE);
  const ci = Boolean(process.env['E2E_S3_ENDPOINT']);
  for (let attempt = 1; ; attempt++) {
    try {
      await s3
        .send(new HeadBucketCommand({ Bucket: STORAGE.bucket }))
        .catch(async (error: unknown) => {
          if ((error as { name?: string }).name !== 'NotFound') throw error;
          await s3.send(new CreateBucketCommand({ Bucket: STORAGE.bucket }));
        });
      return s3;
    } catch (error) {
      if (!ci) return null;
      if (attempt >= 30) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
  }
}

/**
 * RGPD de bout en bout sur une vraie base et un vrai stockage S3 : purge des prospects
 * selon la durée de conservation, export complet (archive relue et dézippée), expiration de
 * l'archive, suppression d'un compte (Stripe, cache, fichiers, base, comptes).
 */
describe('RGPD : purge, export et suppression (intégration)', () => {
  const config = {
    get: (key: string) => (key === 'APP_URL' ? 'https://app.weboria.test' : undefined),
    getOrThrow: () => INT_ENV.DATABASE_URL,
  } as unknown as ConfigService<WorkerEnv, true>;
  const prisma = new PrismaService(config as unknown as ConfigService);
  const sent: OutgoingMail[] = [];
  const mailer = {
    send: async (mail: OutgoingMail) => void sent.push(mail),
  } as unknown as MailerService;

  let s3: S3Client | null = null;
  let storage: WorkerStorage | null = null;
  let counter = 0;

  async function createSite(name: string, overrides: { leadRetentionMonths?: number } = {}) {
    counter += 1;
    const owner = await prisma.user.create({
      data: {
        email: `rgpd-${Date.now()}-${counter}@example.test`,
        firstName: 'Julien',
        lastName: 'Martin',
      },
    });
    const site = await prisma.site.create({
      data: {
        name,
        slug: `rgpd-${Date.now()}-${counter}`,
        trade: 'plombier',
        status: 'ACTIVE',
        ...overrides,
        members: { create: { userId: owner.id, role: 'OWNER' } },
      },
    });
    return { siteId: site.id, ownerId: owner.id, ownerEmail: owner.email };
  }

  async function createLead(siteId: string, name: string, lastActivityAt = new Date()) {
    return prisma.lead.create({
      data: {
        siteId,
        name,
        subject: 'Fuite sous l’évier',
        email: `${name.toLowerCase().replace(/\W+/g, '.')}@example.test`,
        channel: 'QUOTE_FORM',
        lastActivityAt,
        events: { create: { type: 'LEAD_RECEIVED' } },
      },
    });
  }

  async function keys(prefix: string): Promise<string[]> {
    const page = await s3!.send(
      new ListObjectsV2Command({ Bucket: STORAGE.bucket, Prefix: prefix }),
    );
    return (page.Contents ?? []).map((object) => object.Key ?? '');
  }

  async function put(key: string, body = 'contenu'): Promise<void> {
    await s3!.send(new PutObjectCommand({ Bucket: STORAGE.bucket, Key: key, Body: body }));
  }

  /** Une ligne dans chaque table reliée au site. */
  async function seedEverything(siteId: string, hostname: string, ownerId: string): Promise<void> {
    const content = await prisma.siteContent.create({
      data: {
        siteId,
        version: 1,
        status: 'PUBLISHED',
        schemaVersion: 1,
        data: {},
        primaryColor: '#0e7c66',
        style: 'MODERN',
        publishedAt: new Date(),
      },
    });
    await prisma.site.update({ where: { id: siteId }, data: { publishedContentId: content.id } });
    const subscription = await prisma.subscription.create({
      data: { siteId, plan: 'pro', status: 'ACTIVE', stripeSubscriptionId: `sub_${siteId}` },
    });
    await prisma.invoice.create({
      data: {
        siteId,
        subscriptionId: subscription.id,
        stripeInvoiceId: `in_${siteId}`,
        status: 'PAID',
        amountExclTaxCents: 5900,
        taxCents: 1180,
        amountInclTaxCents: 7080,
        issuedAt: new Date(),
      },
    });
    const report = await prisma.monthlyReport.create({
      data: {
        siteId,
        month: new Date('2026-09-01T00:00:00Z'),
        headline: 'Mois',
        summary: 'Résumé',
        metrics: {},
      },
    });
    await prisma.advice.create({
      data: {
        siteId,
        reportId: report.id,
        title: 'Conseil',
        body: 'Texte.',
        expectedEffect: 'Effet',
      },
    });
    await prisma.domain.create({
      data: {
        siteId,
        hostname,
        type: 'CUSTOM',
        status: 'ACTIVE',
        isPrimary: true,
        managedByWeboria: true,
      },
    });
    await prisma.siteInvitation.create({
      data: {
        siteId,
        email: `invite-${siteId}@example.test`,
        tokenHash: `hash-${siteId}`,
        invitedById: ownerId,
        expiresAt: new Date(Date.now() + DAY_MS),
      },
    });
    await prisma.dataExport.create({ data: { siteId, requestedById: ownerId, status: 'READY' } });
    await prisma.media.create({
      data: { siteId, status: 'READY', contentType: 'image/webp', size: 10 },
    });
  }

  beforeAll(async () => {
    s3 = await storageOrNull();
    storage = s3 ? { config: STORAGE, s3 } : null;
  }, 60_000);

  beforeEach(() => {
    sent.length = 0;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('purge les prospects inactifs au-delà de la conservation de chaque site', async () => {
    const maintenance = new PrivacyMaintenanceService(prisma, null);
    const now = new Date('2026-10-04T03:30:00Z');
    const short = await createSite('Conservation 6 mois', { leadRetentionMonths: 6 });
    const long = await createSite('Conservation 3 ans', { leadRetentionMonths: 36 });
    const sevenMonthsAgo = new Date(now.getTime() - 213 * DAY_MS);

    const expired = await createLead(short.siteId, 'Ancien Prospect', sevenMonthsAgo);
    const recent = await createLead(
      short.siteId,
      'Prospect Récent',
      new Date(now.getTime() - 30 * DAY_MS),
    );
    const keptElsewhere = await createLead(long.siteId, 'Ancien Ailleurs', sevenMonthsAgo);

    expect(await maintenance.purgeLeads(now)).toBeGreaterThanOrEqual(1);

    expect(await prisma.lead.findUnique({ where: { id: expired.id } })).toBeNull();
    // L'historique part avec le prospect.
    expect(await prisma.leadEvent.count({ where: { leadId: expired.id } })).toBe(0);
    expect(await prisma.lead.findUnique({ where: { id: recent.id } })).not.toBeNull();
    expect(await prisma.lead.findUnique({ where: { id: keptElsewhere.id } })).not.toBeNull();
  });

  it('produit l’archive complète d’un seul site, l’envoie par e-mail, puis l’efface à expiration', async (context) => {
    if (!storage || !s3) return context.skip();
    const exports = new DataExportService(prisma, mailer, storage, config);
    const maintenance = new PrivacyMaintenanceService(prisma, storage);
    const martin = await createSite('Plomberie Martin');
    const other = await createSite('Autre site');
    const sophie = await createLead(martin.siteId, 'Sophie Lemoine');
    await createLead(other.siteId, 'Client Étranger');
    await prisma.appointment.create({
      data: {
        siteId: martin.siteId,
        leadId: sophie.id,
        service: 'Dépannage',
        startsAt: new Date('2026-10-14T07:30:00Z'),
        endsAt: new Date('2026-10-14T08:30:00Z'),
      },
    });
    await prisma.dailyStat.create({
      data: { siteId: martin.siteId, date: new Date('2026-09-15T00:00:00Z'), visits: 42, leads: 3 },
    });
    await prisma.integration.create({
      data: {
        siteId: martin.siteId,
        provider: 'GOOGLE_SEARCH_CONSOLE',
        accountEmail: 'julien@example.test',
        accessTokenEncrypted: Buffer.from('jeton-secret'),
      },
    });
    const request = await prisma.dataExport.create({
      data: { siteId: martin.siteId, requestedById: martin.ownerId },
    });
    const now = new Date();

    await exports.run({ siteId: martin.siteId, exportId: request.id }, false, now);

    const ready = await prisma.dataExport.findUniqueOrThrow({ where: { id: request.id } });
    expect(ready).toMatchObject({ status: 'READY', finishedAt: now });
    expect(ready.expiresAt?.getTime()).toBe(now.getTime() + 7 * DAY_MS);

    const object = await s3.send(
      new GetObjectCommand({
        Bucket: STORAGE.bucket,
        Key: STORAGE_KEYS.dataExport(martin.siteId, request.id),
      }),
    );
    const archive = await object.Body!.transformToByteArray();
    expect(archive.byteLength).toBe(ready.size);
    const files = unzipSync(archive);
    expect(Object.keys(files).sort()).toEqual([
      'LISEZ-MOI.txt',
      'abonnement.json',
      'avis-google.json',
      'compte.json',
      'conseils.json',
      'contenu-site.json',
      'domaines.json',
      'factures.csv',
      'photos.json',
      'prospects.csv',
      'prospects.json',
      'rapports.json',
      'recherches-google.csv',
      'rendez-vous.csv',
      'rendez-vous.json',
      'statistiques-quotidiennes.csv',
    ]);
    const read = (name: string) => strFromU8(files[name]!);
    expect(read('prospects.csv')).toContain('Sophie Lemoine');
    expect(read('prospects.csv')).not.toContain('Client Étranger');
    const prospects = JSON.parse(read('prospects.json')) as { name: string; events: unknown[] }[];
    expect(prospects).toEqual([
      expect.objectContaining({ name: 'Sophie Lemoine', events: [expect.anything()] }),
    ]);
    expect(read('statistiques-quotidiennes.csv')).toContain('2026-09-15;42;0;0;0;0;3');
    // Rendez-vous réservés en ligne, avec le client (portabilité).
    expect(read('rendez-vous.csv')).toContain('Dépannage;Confirmé;;Sophie Lemoine');
    const account = read('compte.json');
    expect(JSON.parse(account)).toMatchObject({
      site: { name: 'Plomberie Martin' },
      members: [expect.objectContaining({ email: martin.ownerEmail, role: 'OWNER' })],
      integrations: [expect.objectContaining({ provider: 'GOOGLE_SEARCH_CONSOLE' })],
    });
    expect(account).not.toContain('Encrypted');

    expect(sent).toEqual([
      expect.objectContaining({
        to: martin.ownerEmail,
        subject: 'Votre export de données est prêt',
      }),
    ]);
    expect(sent[0]?.text).toContain('https://app.weboria.test/parametres/donnees');

    // Rejoué (l'e-mail avait échoué) : l'archive n'est pas refaite, seul l'e-mail repart.
    sent.length = 0;
    await exports.run({ siteId: martin.siteId, exportId: request.id }, false, now);
    expect(sent).toHaveLength(1);

    // Un identifiant d'export présenté avec un autre site n'est jamais traité.
    const foreign = await prisma.dataExport.create({ data: { siteId: martin.siteId } });
    await exports.run({ siteId: other.siteId, exportId: foreign.id }, false, now);
    expect((await prisma.dataExport.findUniqueOrThrow({ where: { id: foreign.id } })).status).toBe(
      'PENDING',
    );

    // Expiration : fichier effacé, export marqué expiré.
    expect(
      await maintenance.expireExports(new Date(now.getTime() + 8 * DAY_MS)),
    ).toBeGreaterThanOrEqual(1);
    expect((await prisma.dataExport.findUniqueOrThrow({ where: { id: request.id } })).status).toBe(
      'EXPIRED',
    );
    expect(await keys(STORAGE_KEYS.exportPrefix(martin.siteId))).toEqual([]);
  });

  it('supprime un compte : abonnement résilié, cache purgé, fichiers et données effacés', async (context) => {
    if (!storage || !s3) return context.skip();
    const purged: string[] = [];
    const cache = {
      purge: async ({ siteId }: { siteId: string }) => void purged.push(siteId),
    } as unknown as SiteCachePurgeService;
    const canceled: string[] = [];
    const stripe = {
      subscriptions: {
        list: async () => ({
          data: [
            { id: 'sub_active', status: 'active' },
            { id: 'sub_old', status: 'canceled' },
          ],
        }),
        cancel: async (id: string) => void canceled.push(id),
      },
      customers: { del: async (id: string) => void deletedCustomers.push(id) },
    } as unknown as Stripe;
    const deletedCustomers: string[] = [];
    const renewals: [string, boolean][] = [];
    const registrar = {
      setAutoRenew: async (hostname: string, enabled: boolean) =>
        void renewals.push([hostname, enabled]),
    };
    const deletion = new SiteDeletionService(
      prisma,
      cache,
      mailer,
      storage,
      stripe,
      { registrar } as never,
      config,
    );
    const maintenance = new PrivacyMaintenanceService(prisma, null);

    const martin = await createSite('Site à supprimer');
    const other = await createSite('Site voisin');
    // Collaborateur : son compte lui appartient et reste.
    const editor = await prisma.user.create({
      data: { email: `editeur-${Date.now()}@example.test`, firstName: 'Léa', lastName: 'Roux' },
    });
    await prisma.siteMember.create({
      data: { siteId: martin.siteId, userId: editor.id, role: 'EDITOR' },
    });
    // Second propriétaire qui a un autre site : son compte reste aussi.
    await prisma.siteMember.create({
      data: { siteId: martin.siteId, userId: other.ownerId, role: 'OWNER' },
    });
    const customer = `cus_${Date.now()}`;
    await prisma.site.update({
      where: { id: martin.siteId },
      data: { stripeCustomerId: customer },
    });
    await createLead(martin.siteId, 'Prospect Supprimé');
    // Toutes les tables reliées, contraintes composites et trigger de la version en ligne compris.
    const hostname = `supprime-${Date.now()}.fr`;
    await seedEverything(martin.siteId, hostname, martin.ownerId);
    await prisma.session.create({
      data: {
        userId: martin.ownerId,
        tokenHash: `hash-${Date.now()}`,
        expiresAt: new Date(Date.now() + DAY_MS),
      },
    });
    await put(STORAGE_KEYS.image(martin.siteId, 'photo-1'));
    await put(STORAGE_KEYS.upload(martin.siteId, 'photo-2'));
    await put(STORAGE_KEYS.dataExport(martin.siteId, 'export-1'));
    await put(STORAGE_KEYS.image(other.siteId, 'photo-voisin'));

    // Pas encore demandée : rien ne se passe.
    await deletion.delete({ siteId: martin.siteId });
    expect(await prisma.site.findUnique({ where: { id: martin.siteId } })).not.toBeNull();

    const requestedAt = new Date(Date.now() - 2 * 60 * 60_000);
    await prisma.site.update({
      where: { id: martin.siteId },
      data: { status: 'CLOSED', deletionRequestedAt: requestedAt },
    });
    // Restée en plan plus d'une heure : la tâche de nuit la reprend.
    expect((await maintenance.run()).pendingDeletions).toContain(martin.siteId);

    await deletion.delete({ siteId: martin.siteId });

    expect(canceled).toEqual(['sub_active']);
    expect(deletedCustomers).toEqual([customer]);
    expect(renewals).toEqual([[hostname, false]]);
    expect(purged).toEqual([martin.siteId]);
    for (const count of [
      prisma.siteContent.count({ where: { siteId: martin.siteId } }),
      prisma.subscription.count({ where: { siteId: martin.siteId } }),
      prisma.invoice.count({ where: { siteId: martin.siteId } }),
      prisma.monthlyReport.count({ where: { siteId: martin.siteId } }),
      prisma.advice.count({ where: { siteId: martin.siteId } }),
      prisma.domain.count({ where: { siteId: martin.siteId } }),
      prisma.siteInvitation.count({ where: { siteId: martin.siteId } }),
      prisma.dataExport.count({ where: { siteId: martin.siteId } }),
      prisma.media.count({ where: { siteId: martin.siteId } }),
    ]) {
      expect(await count).toBe(0);
    }
    expect(await prisma.site.findUnique({ where: { id: martin.siteId } })).toBeNull();
    expect(await prisma.lead.count({ where: { siteId: martin.siteId } })).toBe(0);
    expect(await prisma.user.findUnique({ where: { id: martin.ownerId } })).toBeNull();
    expect(await prisma.session.count({ where: { userId: martin.ownerId } })).toBe(0);
    expect(await prisma.user.findUnique({ where: { id: editor.id } })).not.toBeNull();
    expect(await prisma.user.findUnique({ where: { id: other.ownerId } })).not.toBeNull();
    expect(await prisma.site.findUnique({ where: { id: other.siteId } })).not.toBeNull();

    expect(await keys(STORAGE_KEYS.sitePrefix(martin.siteId))).toEqual([]);
    expect(await keys(STORAGE_KEYS.uploadPrefix(martin.siteId))).toEqual([]);
    expect(await keys(STORAGE_KEYS.exportPrefix(martin.siteId))).toEqual([]);
    expect(await keys(STORAGE_KEYS.sitePrefix(other.siteId))).toHaveLength(1);

    expect(sent.map((mail) => mail.to).sort()).toEqual(
      [martin.ownerEmail, other.ownerEmail].sort(),
    );
    expect(sent[0]?.subject).toBe('Votre site Site à supprimer a été supprimé');

    // Rejouée : plus rien à faire, aucun e-mail de plus.
    await deletion.delete({ siteId: martin.siteId });
    expect(sent).toHaveLength(2);
    expect((await maintenance.run()).pendingDeletions).not.toContain(martin.siteId);
  });

  it('ne supprime rien tant que Stripe ou le stockage manquent alors qu’ils sont nécessaires', async () => {
    const cache = { purge: async () => undefined } as unknown as SiteCachePurgeService;
    const registrar = { setAutoRenew: async () => undefined };
    const martin = await createSite('Sans Stripe');
    await prisma.site.update({
      where: { id: martin.siteId },
      data: {
        status: 'CLOSED',
        deletionRequestedAt: new Date(),
        stripeCustomerId: `cus_absent_${Date.now()}`,
      },
    });
    const withoutStripe = new SiteDeletionService(
      prisma,
      cache,
      mailer,
      storage,
      null,
      { registrar } as never,
      config,
    );
    await expect(withoutStripe.delete({ siteId: martin.siteId })).rejects.toThrow(/Stripe/);
    expect(await prisma.site.findUnique({ where: { id: martin.siteId } })).not.toBeNull();

    await prisma.site.update({ where: { id: martin.siteId }, data: { stripeCustomerId: null } });
    await prisma.media.create({
      data: { siteId: martin.siteId, status: 'READY', contentType: 'image/webp', size: 10 },
    });
    const withoutStorage = new SiteDeletionService(
      prisma,
      cache,
      mailer,
      null,
      null,
      { registrar } as never,
      config,
    );
    await expect(withoutStorage.delete({ siteId: martin.siteId })).rejects.toThrow(/S3/);
    expect(await prisma.site.findUnique({ where: { id: martin.siteId } })).not.toBeNull();
    expect(sent).toEqual([]);
  });

  it('abandonne l’export d’un site fermé entre-temps, sans laisser d’archive', async (context) => {
    if (!storage || !s3) return context.skip();
    const exports = new DataExportService(prisma, mailer, storage, config);
    const martin = await createSite('Export puis suppression');
    const request = await prisma.dataExport.create({
      data: { siteId: martin.siteId, requestedById: martin.ownerId },
    });
    await prisma.site.update({
      where: { id: martin.siteId },
      data: { status: 'CLOSED', deletionRequestedAt: new Date() },
    });

    await exports.run({ siteId: martin.siteId, exportId: request.id }, false);

    expect((await prisma.dataExport.findUniqueOrThrow({ where: { id: request.id } })).status).toBe(
      'FAILED',
    );
    expect(await keys(STORAGE_KEYS.exportPrefix(martin.siteId))).toEqual([]);
    expect(sent).toEqual([]);
  });
});
