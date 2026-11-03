import { S3Client } from '@aws-sdk/client-s3';
import { isLocalHostname } from '@weboria/site-schema';
import { z } from 'zod';

/**
 * Stockage des photos (compatible S3 : RustFS en local, Hetzner Object Storage en production),
 * partagé par l'API (envois présignés) et le worker (traitement). Deux dossiers :
 * - `uploads/<siteId>/<mediaId>` : originaux envoyés par le navigateur, privés, expirés au
 *   bout d'un jour par une règle du bucket ;
 * - `sites/<siteId>/<mediaId>.webp` : images traitées, en lecture publique (`S3_PUBLIC_URL`) ;
 * - `exports/<siteId>/<exportId>.zip` : exports RGPD, privés, lus seulement par l'API.
 */
export interface StorageConfig {
  /** Point d'accès S3 (vide : AWS, déduit de la région). */
  endpoint?: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** Adresses `<endpoint>/<bucket>/<clé>` (RustFS, la plupart des S3 hors AWS). */
  forcePathStyle: boolean;
  /** URL publique du bucket, sans barre finale. */
  publicUrl: string;
}

const optional = z
  .string()
  .optional()
  .transform((value) => value?.trim() || undefined);

/** Variables S3_* (communes à l'API et au worker), toutes optionnelles : sans elles, pas d'envoi. */
export const storageEnvShape = {
  S3_ENDPOINT: optional.pipe(z.url().optional()),
  S3_REGION: optional,
  S3_BUCKET: optional,
  S3_ACCESS_KEY_ID: optional,
  S3_SECRET_ACCESS_KEY: optional,
  S3_FORCE_PATH_STYLE: optional.transform((value) => value !== 'false'),
  /** URL publique du stockage des images : seules ses images sont servies sur les sites. */
  S3_PUBLIC_URL: optional.pipe(z.url({ protocol: /^https?$/ }).optional()),
};

type StorageEnv = z.infer<z.ZodObject<typeof storageEnvShape>>;

/** Secret du stockage local (docker-compose, CI) : refusé en production. */
export const DEV_STORAGE_SECRET = 'vitrio-local-secret';

/** Variables S3 obligatoires ensemble (l'URL publique et le point d'accès mis à part). */
const REQUIRED = ['S3_REGION', 'S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'] as const;

/**
 * Contrôles de cohérence, à appeler depuis le `superRefine` du schéma d'environnement :
 * variables S3 toutes ensemble, et URL publique en https (http seulement pour un stockage
 * local de développement).
 */
export function checkStorageEnv(
  env: StorageEnv & { NODE_ENV: string },
  ctx: z.RefinementCtx,
): void {
  const defined = REQUIRED.filter((key) => env[key]);
  if (defined.length > 0 && defined.length < REQUIRED.length) {
    ctx.addIssue({
      code: 'custom',
      path: ['S3_BUCKET'],
      message: `${REQUIRED.join(', ')} vont ensemble.`,
    });
  }
  if (defined.length === REQUIRED.length && !env.S3_PUBLIC_URL) {
    ctx.addIssue({
      code: 'custom',
      path: ['S3_PUBLIC_URL'],
      message: 'S3_PUBLIC_URL est obligatoire avec le stockage S3.',
    });
  }
  if (env.NODE_ENV === 'production' && env.S3_SECRET_ACCESS_KEY === DEV_STORAGE_SECRET) {
    ctx.addIssue({
      code: 'custom',
      path: ['S3_SECRET_ACCESS_KEY'],
      message: 'S3_SECRET_ACCESS_KEY a sa valeur de développement.',
    });
  }
  if (env.S3_PUBLIC_URL) {
    const url = new URL(env.S3_PUBLIC_URL);
    const local = url.protocol === 'http:' && isLocalHostname(url.hostname);
    if (url.protocol !== 'https:' && (!local || env.NODE_ENV === 'production')) {
      ctx.addIssue({
        code: 'custom',
        path: ['S3_PUBLIC_URL'],
        message:
          'S3_PUBLIC_URL doit être en https (http seulement pour localhost, hors production).',
      });
    }
  }
}

/** Configuration du stockage, ou `null` s'il n'est pas configuré (envoi de photos désactivé). */
export function storageConfigFrom(env: StorageEnv): StorageConfig | null {
  if (
    !env.S3_REGION ||
    !env.S3_BUCKET ||
    !env.S3_ACCESS_KEY_ID ||
    !env.S3_SECRET_ACCESS_KEY ||
    !env.S3_PUBLIC_URL
  ) {
    return null;
  }
  return {
    ...(env.S3_ENDPOINT ? { endpoint: env.S3_ENDPOINT } : {}),
    region: env.S3_REGION,
    bucket: env.S3_BUCKET,
    accessKeyId: env.S3_ACCESS_KEY_ID,
    secretAccessKey: env.S3_SECRET_ACCESS_KEY,
    forcePathStyle: env.S3_FORCE_PATH_STYLE,
    publicUrl: env.S3_PUBLIC_URL.replace(/\/+$/, ''),
  };
}

export function createS3Client(config: StorageConfig): S3Client {
  return new S3Client({
    ...(config.endpoint ? { endpoint: config.endpoint } : {}),
    region: config.region,
    forcePathStyle: config.forcePathStyle,
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
    // Les stockages compatibles S3 ne gèrent pas tous les sommes de contrôle CRC32 par défaut.
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
}

/** Clés des objets : toujours préfixées par le site (isolation, suppression du site). */
export const STORAGE_KEYS = {
  upload: (siteId: string, mediaId: string) => `uploads/${siteId}/${mediaId}`,
  image: (siteId: string, mediaId: string) => `sites/${siteId}/${mediaId}.webp`,
  /** Archive d'export des données (privée, effacée après `DATA_EXPORT_TTL_DAYS`). */
  dataExport: (siteId: string, exportId: string) => `exports/${siteId}/${exportId}.zip`,
  /** Tous les objets d'un site, par dossier (suppression du site, étape 14). */
  sitePrefix: (siteId: string) => `sites/${siteId}/`,
  uploadPrefix: (siteId: string) => `uploads/${siteId}/`,
  exportPrefix: (siteId: string) => `exports/${siteId}/`,
} as const;

export function publicObjectUrl(config: StorageConfig, key: string): string {
  return `${config.publicUrl}/${key}`;
}
