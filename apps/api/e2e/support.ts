import type { INestApplication } from '@nestjs/common';
import { DiscoveryModule } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { hash } from '@node-rs/argon2';
import { PrismaService } from '@vitrio/server-prisma';
import request from 'supertest';

/** Origine du dashboard : exigée par le contrôle CSRF sur les requêtes qui modifient. */
export const ORIGIN = 'http://localhost:4200';
export const SESSION_COOKIE = 'vitrio_session';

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

/** Extrait `vitrio_session=…` des en-têtes Set-Cookie. */
export function sessionCookie(setCookie: string | string[] | undefined): string {
  const cookies = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  const session = cookies.find((cookie) => cookie.startsWith(`${SESSION_COOKIE}=`));
  if (!session) throw new Error('Cookie de session absent de la réponse.');
  return session.split(';')[0] ?? '';
}
