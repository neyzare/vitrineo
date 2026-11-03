/**
 * Importe la banque de photos d'ambiance dans le stockage : `pnpm stock:import`.
 * Idempotent : une photo déjà présente n'est ni retéléchargée ni réécrite.
 *
 * Pour chaque entrée de tools/stock/manifest.json (photos CC0 ou domaine public, source et
 * auteur notés) : téléchargement de l'original, 1600 px de large au plus, WebP, métadonnées
 * retirées (EXIF, GPS), envoi vers `stock/<fichier>` (lecture publique, `pnpm storage:init`).
 * Les objets sont servis `immutable` : une photo remplacée prend un nouveau nom de fichier.
 */
import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { HeadObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { createS3Client, storageConfigFrom, storageEnvShape } from '@weboria/server-storage';
import sharp from 'sharp';
import { z } from 'zod';

interface StockEntry {
  file: string;
  original: string;
  license: string;
  width: number;
  height: number;
}

const env = z.object(storageEnvShape).parse(process.env);
const config = storageConfigFrom(env);
const manifest = JSON.parse(
  readFileSync(new URL('./manifest.json', import.meta.url), 'utf8'),
) as Record<string, StockEntry[]>;

async function exists(s3: ReturnType<typeof createS3Client>, Key: string): Promise<boolean> {
  try {
    await s3.send(new HeadObjectCommand({ Bucket: config?.bucket, Key }));
    return true;
  } catch (error) {
    // Absent seulement sur 404 : une erreur d'accès ou de réseau doit se voir.
    if ((error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404)
      return false;
    throw error;
  }
}

async function main(): Promise<void> {
  if (!config) {
    console.error('Stockage non configuré : renseigner les variables S3_* du .env.');
    process.exitCode = 1;
    return;
  }
  const s3 = createS3Client(config);
  let imported = 0;
  let skipped = 0;
  for (const entry of Object.values(manifest).flat()) {
    if (!['CC0', 'PDM'].includes(entry.license)) throw new Error(`Licence refusée : ${entry.file}`);
    const Key = `stock/${entry.file}`;
    if (await exists(s3, Key)) {
      skipped += 1;
      continue;
    }
    const response = await fetch(entry.original, {
      headers: { 'user-agent': 'WeboriaStock/1.0' },
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok || !response.headers.get('content-type')?.startsWith('image/'))
      throw new Error(`${entry.file} : téléchargement impossible (${response.status})`);
    const { data: body, info } = await sharp(Buffer.from(await response.arrayBuffer()))
      .rotate()
      .resize({ width: 1600, withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer({ resolveWithObject: true });
    // Le catalogue (STOCK_IMAGES) annonce ces dimensions dans le HTML des sites.
    if (info.width !== entry.width || info.height !== entry.height)
      throw new Error(
        `${entry.file} : ${info.width}x${info.height}, le manifeste annonce ${entry.width}x${entry.height}`,
      );
    await s3.send(
      new PutObjectCommand({
        Bucket: config.bucket,
        Key,
        Body: body,
        ContentType: 'image/webp',
        CacheControl: 'public, max-age=31536000, immutable',
      }),
    );
    imported += 1;
    console.log(`${Key} (${Math.round(body.length / 1024)} Ko)`);
  }
  console.log(`Banque d'ambiance : ${imported} photo(s) importée(s), ${skipped} déjà présente(s).`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
