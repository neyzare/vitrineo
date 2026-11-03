import { CreateBucketCommand, HeadBucketCommand, type S3Client } from '@aws-sdk/client-s3';
import type { INestApplication } from '@nestjs/common';
import { DiscoveryModule } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { hash } from '@node-rs/argon2';
import { PrismaService } from '@weboria/server-prisma';
import { createS3Client } from '@weboria/server-storage';
import request from 'supertest';

/** Origine du dashboard : exigée par le contrôle CSRF sur les requêtes qui modifient. */
export const ORIGIN = 'http://localhost:4200';
export const SESSION_COOKIE = 'weboria_session';

export interface E2eApp {
  app: INestApplication;
  prisma: PrismaService;
  http: () => ReturnType<typeof request>;
}

/**
 * Démarre l'API complète avec la même configuration HTTP que `main.ts`. `env` s'applique
 * avant le chargement du module (la configuration est lue à l'import), puis l'environnement
 * est rétabli : les fichiers de test peuvent partager un même processus, et une surcharge
 * (limite de débit abaissée) ne doit pas fuir vers les suivants.
 */
export async function createE2eApp(env: Record<string, string> = {}): Promise<E2eApp> {
  const previous = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]));
  Object.assign(process.env, env);
  try {
    const { AppModule } = await import('../src/app/app.module');
    const { configureApp } = await import('../src/app/configure-app');

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule, DiscoveryModule],
    }).compile();
    // Comme main.ts : corps brut conservé pour la signature des webhooks Stripe.
    const app = moduleRef.createNestApplication({ rawBody: true });
    configureApp(app);
    await app.init();
    return { app, prisma: app.get(PrismaService), http: () => request(app.getHttpServer()) };
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

let counter = 0;

/** Adresse unique par test (la base est partagée par tous les fichiers). */
export function uniqueEmail(label: string): string {
  counter += 1;
  return `${label}-${Date.now()}-${counter}@example.test`;
}

export async function createUser(
  prisma: PrismaService,
  email: string,
  password: string,
): Promise<{ id: string }> {
  return prisma.user.create({
    data: {
      email,
      firstName: 'Test',
      lastName: 'E2E',
      // Coût réduit : ce hash ne sert qu'aux tests.
      passwordHash: await hash(password, { memoryCost: 1024, timeCost: 1, parallelism: 1 }),
      emailVerifiedAt: new Date(),
    },
    select: { id: true },
  });
}

export async function createSite(
  prisma: PrismaService,
  ownerId: string,
  name: string,
  status: 'ACTIVE' | 'CLOSED' = 'ACTIVE',
): Promise<{ id: string }> {
  counter += 1;
  return prisma.site.create({
    data: {
      name,
      slug: `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now()}-${counter}`,
      trade: 'plombier',
      status,
      // Formule Premium sans abonnement (comme une mise en ligne sans paiement) : toutes les
      // fonctionnalités ; les droits par formule ont leurs propres tests.
      onboarding: { plan: { plan: 'premium' } },
      members: { create: { userId: ownerId, role: 'OWNER' } },
    },
    select: { id: true },
  });
}

/** Se connecte et renvoie l'en-tête Cookie à rejouer. */
export async function login(e2e: E2eApp, email: string, password: string): Promise<string> {
  const response = await e2e
    .http()
    .post('/api/auth/login')
    .set('Origin', ORIGIN)
    .send({ email, password })
    .expect(204);
  return sessionCookie(response.headers['set-cookie']);
}

/** Extrait `weboria_session=…` des en-têtes Set-Cookie. */
export function sessionCookie(setCookie: string | string[] | undefined): string {
  const cookies = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  const session = cookies.find((cookie) => cookie.startsWith(`${SESSION_COOKIE}=`));
  if (!session) throw new Error('Cookie de session absent de la réponse.');
  return session.split(';')[0] ?? '';
}

/** Stockage S3 des tests (RustFS local ou service de la CI). */
export const E2E_S3 = {
  S3_ENDPOINT: process.env['E2E_S3_ENDPOINT'] ?? 'http://localhost:9100',
  S3_REGION: 'us-east-1',
  S3_BUCKET: 'weboria-e2e',
  S3_ACCESS_KEY_ID: process.env['E2E_S3_ACCESS_KEY_ID'] ?? 'weboria',
  S3_SECRET_ACCESS_KEY: process.env['E2E_S3_SECRET_ACCESS_KEY'] ?? 'vitrio-local-secret',
  S3_FORCE_PATH_STYLE: 'true',
  S3_PUBLIC_URL: 'https://media.example.test/weboria-e2e',
};

/**
 * Client S3 des tests, bucket créé au besoin ; `null` en local sans RustFS (tests ignorés).
 * En CI (`E2E_S3_ENDPOINT`), le service peut démarrer après les tests : réessaie 30 s, et un
 * stockage injoignable est une erreur, jamais un test ignoré.
 */
export async function e2eStorage(): Promise<S3Client | null> {
  const s3 = createS3Client({
    endpoint: E2E_S3.S3_ENDPOINT,
    region: E2E_S3.S3_REGION,
    bucket: E2E_S3.S3_BUCKET,
    accessKeyId: E2E_S3.S3_ACCESS_KEY_ID,
    secretAccessKey: E2E_S3.S3_SECRET_ACCESS_KEY,
    forcePathStyle: true,
    publicUrl: E2E_S3.S3_PUBLIC_URL,
  });
  const ci = Boolean(process.env['E2E_S3_ENDPOINT']);
  for (let attempt = 1; ; attempt++) {
    try {
      await s3
        .send(new HeadBucketCommand({ Bucket: E2E_S3.S3_BUCKET }))
        .catch(async (error: unknown) => {
          if ((error as { name?: string }).name !== 'NotFound') throw error;
          await s3.send(new CreateBucketCommand({ Bucket: E2E_S3.S3_BUCKET }));
        });
      return s3;
    } catch (error) {
      if (!ci) return null;
      if (attempt >= 30) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
  }
}
