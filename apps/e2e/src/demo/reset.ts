import { config } from 'dotenv';
import { Client } from 'pg';

/**
 * Avant le tournage : supprime les comptes et sites des tournages précédents, pour que la
 * vidéo montre `plomberie-durand.weboria.fr` et non `plomberie-durand-2.weboria.fr`.
 * Ne touche qu'aux données de démonstration (base de dev).
 */
export default async function reset(): Promise<void> {
  config({ path: '.env', quiet: true });
  const client = new Client({ connectionString: process.env['DATABASE_URL'] });
  await client.connect();
  try {
    await client.query(`DELETE FROM "Site" WHERE slug LIKE 'plomberie-durand%'`);
    await client.query(`DELETE FROM "User" WHERE email LIKE 'julien.durand.%@example.com'`);
  } finally {
    await client.end();
  }
}
