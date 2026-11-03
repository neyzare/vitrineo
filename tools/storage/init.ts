/**
 * Prépare le bucket des photos (local ou production) : `pnpm storage:init`.
 * Idempotent : peut être relancé après un changement d'origine du dashboard.
 *
 * - bucket créé s'il n'existe pas ;
 * - lecture publique limitée à `sites/*` (images traitées) et `stock/*` (banque de photos
 *   d'ambiance, `pnpm stock:import`) : les originaux (`uploads/*`) restent privés ;
 * - CORS : envoi (POST présigné) autorisé depuis le dashboard (APP_URL) uniquement ;
 * - originaux supprimés au bout d'un jour (traités ou abandonnés).
 */
import 'dotenv/config';
import {
  CreateBucketCommand,
  HeadBucketCommand,
  PutBucketCorsCommand,
  PutBucketLifecycleConfigurationCommand,
  PutBucketPolicyCommand,
} from '@aws-sdk/client-s3';
import { createS3Client, storageConfigFrom, storageEnvShape } from '@weboria/server-storage';
import { z } from 'zod';

const env = z.object({ ...storageEnvShape, APP_URL: z.url() }).parse(process.env);
const config = storageConfigFrom(env);
async function main(): Promise<void> {
  if (!config) {
    console.error('Stockage non configuré : renseigner les variables S3_* du .env.');
    process.exitCode = 1;
    return;
  }
  const s3 = createS3Client(config);
  const Bucket = config.bucket;

  try {
    await s3.send(new HeadBucketCommand({ Bucket }));
    console.log(`Bucket ${Bucket} déjà présent.`);
  } catch {
    await s3.send(new CreateBucketCommand({ Bucket }));
    console.log(`Bucket ${Bucket} créé.`);
  }

  await s3.send(
    new PutBucketPolicyCommand({
      Bucket,
      Policy: JSON.stringify({
        Version: '2012-10-17',
        Statement: [
          {
            Sid: 'PublicSiteImages',
            Effect: 'Allow',
            Principal: '*',
            Action: ['s3:GetObject'],
            Resource: [`arn:aws:s3:::${Bucket}/sites/*`, `arn:aws:s3:::${Bucket}/stock/*`],
          },
        ],
      }),
    }),
  );
  console.log('Lecture publique : sites/* et stock/* uniquement.');

  const origin = new URL(env.APP_URL).origin;
  await s3.send(
    new PutBucketCorsCommand({
      Bucket,
      CORSConfiguration: {
        CORSRules: [
          {
            AllowedOrigins: [origin],
            AllowedMethods: ['POST'],
            AllowedHeaders: ['*'],
            MaxAgeSeconds: 3600,
          },
        ],
      },
    }),
  );
  console.log(`CORS : envois autorisés depuis ${origin}.`);

  await s3.send(
    new PutBucketLifecycleConfigurationCommand({
      Bucket,
      LifecycleConfiguration: {
        Rules: [
          {
            ID: 'expire-uploads',
            Status: 'Enabled',
            Filter: { Prefix: 'uploads/' },
            Expiration: { Days: 1 },
          },
          {
            // Filet de sécurité : le worker efface déjà chaque archive à son expiration.
            ID: 'expire-exports',
            Status: 'Enabled',
            Filter: { Prefix: 'exports/' },
            Expiration: { Days: 8 },
          },
        ],
      },
    }),
  );
  console.log('Originaux (uploads/*) supprimés au bout d’un jour, exports (exports/*) de 8.');
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
