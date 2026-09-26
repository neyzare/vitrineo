import { execFileSync } from 'node:child_process';
import Redis from 'ioredis';
import { Client } from 'pg';
import { E2E_ENV } from './e2e-env';

/**
 * Prépare les tests e2e : recrée la base de test, applique les migrations, vide le Redis de
 * test. Refuse toute base dont le nom ne finit pas par `_test` (jamais la base de dev).
 */
export default async function setup(): Promise<void> {
  const databaseUrl = new URL(E2E_ENV.DATABASE_URL);
  const database = databaseUrl.pathname.slice(1);
  if (!/^[a-z0-9_]+_test$/.test(database)) {
    throw new Error(`Base de test refusée : « ${database} » doit finir par _test.`);
  }

  const admin = new URL(databaseUrl);
  admin.pathname = '/postgres';
  const client = new Client({ connectionString: admin.toString() });
  await client.connect();
  try {
    await client.query(`DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`);
    await client.query(`CREATE DATABASE "${database}"`);
  } finally {
    await client.end();
  }

  execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
    cwd: new URL('../../../', import.meta.url).pathname,
    env: { ...process.env, DATABASE_URL: databaseUrl.toString() },
    stdio: 'pipe',
  });

  const redisUrl = E2E_ENV.REDIS_URL;
  if (!/\/(1[0-5])$/.test(redisUrl)) {
    throw new Error(`Redis de test refusé : « ${redisUrl} » doit viser une base 10 à 15.`);
  }
  const redis = new Redis(redisUrl);
  await redis.flushdb();
  await redis.quit();
}
