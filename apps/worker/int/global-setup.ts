import { execFileSync } from 'node:child_process';
import { Client } from 'pg';
import { INT_ENV } from './int-env';

/**
 * Recrée la base de test du worker et applique les migrations (partitions comprises). Refuse
 * toute base dont le nom ne finit pas par `_test` (jamais la base de dev).
 */
export default async function setup(): Promise<void> {
  const databaseUrl = new URL(INT_ENV.DATABASE_URL);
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
}
