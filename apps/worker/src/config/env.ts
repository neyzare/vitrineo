import { DEV_TOKEN_ENCRYPTION_KEY } from '@vitrio/server-crypto';
import { checkDomainsEnv, domainsEnvShape } from '@vitrio/server-domains';
import { checkStorageEnv, storageEnvShape } from '@vitrio/server-storage';
import { DEV_INTERNAL_API_TOKEN } from '@vitrio/shared-types';
import { z } from 'zod';

const optionalString = z
  .string()
  .optional()
  .transform((value) => value || undefined);

/** Variables d'environnement du worker, validées au démarrage (fail fast). */
export const workerEnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    DATABASE_URL: z.url(),
    REDIS_URL: z.url(),
    /** Origine du dashboard : liens des e-mails (réinitialisation du mot de passe…). */
    APP_URL: z.url().transform((url) => new URL(url).origin),
    /** Serveur SMTP (Mailpit en local, voir docker-compose.yml). */
    SMTP_HOST: z.string().min(1),
    SMTP_PORT: z.coerce.number().int().positive(),
    SMTP_USER: z.string().optional(),
    SMTP_PASSWORD: z.string().optional(),
    MAIL_FROM: z.string().min(3),
    /** SMS transactionnels (Brevo). Vide : SMS simulés dans les journaux (local). */
    BREVO_API_KEY: z
      .string()
      .optional()
      .transform((value) => value || undefined),
    /** Expéditeur affiché des SMS (11 caractères alphanumériques au plus). */
    BREVO_SMS_SENDER: z
      .string()
      .regex(/^[A-Za-z0-9]{1,11}$/)
      .default('Vitrio'),
    /** Synchro Google Search Console : identifiants OAuth de l'API (vides : synchro désactivée). */
    GOOGLE_OAUTH_CLIENT_ID: optionalString,
    GOOGLE_OAUTH_CLIENT_SECRET: optionalString,
    /** Même trousseau que l'API pour déchiffrer les jetons OAuth (voir apps/api/src/config/env.ts). */
    TOKEN_ENCRYPTION_KEY: optionalString,
    TOKEN_ENCRYPTION_KEY_VERSION: z.coerce.number().int().positive().default(1),
    TOKEN_ENCRYPTION_OLD_KEYS: optionalString,
    /** Mois d'événements bruts gardés (déjà résumés dans DailyStat), 2 au minimum. */
    ANALYTICS_RAW_RETENTION_MONTHS: z.coerce.number().int().min(2).default(13),
    /** Stockage des photos (S3_*, voir libs/server/storage) ; sans lui, photos non traitées. */
    ...storageEnvShape,
    /**
     * Abonnements : traitement des événements Stripe (relus chez Stripe). Vide : aucun
     * traitement (développement sans paiement).
     */
    STRIPE_SECRET_KEY: optionalString,
    /**
     * API interne (mise en ligne d'une inscription payée) : même jeton que l'API et le rendu
     * des sites. Valeur de développement hors production.
     */
    INTERNAL_API_URL: optionalString.pipe(z.url().optional()),
    INTERNAL_API_TOKEN: optionalString.pipe(z.string().min(32).optional()),
    /** Noms de domaine : registrar, plafond du domaine inclus, proxy des sites. */
    ...domainsEnvShape,
    /** Relances de Stripe après un paiement refusé (réglage du compte), en jours. */
    BILLING_GRACE_DAYS: z.coerce.number().int().min(1).max(30).default(7),
    /** Rédaction des textes à l'onboarding (API Claude). Vide : textes par défaut, sans IA. */
    ANTHROPIC_API_KEY: optionalString,
    ANTHROPIC_MODEL: z.string().min(1).default('claude-sonnet-5-5'),
    /** Modèle propre à une tâche ; vide : ANTHROPIC_MODEL. */
    AI_MODEL_SITE: optionalString,
    /** Relecture du site rédigé ; vide : pas de relecture. */
    AI_MODEL_SITE_REVIEW: optionalString,
    AI_MODEL_CITY_PAGES: optionalString,
    AI_MODEL_REPORT: optionalString,
    AI_MODEL_REVIEW_REPLY: optionalString,
    /** Modèle essayé une fois quand celui de la tâche est en panne (surcharge, 5xx, délai). */
    AI_FALLBACK_MODEL: optionalString,
    /** Profondeur de réflexion du modèle : plus haut, plus lent et plus cher. */
    AI_EFFORT: z.enum(['low', 'medium', 'high']).default('medium'),
    /**
     * Tarif de repli en dollars par million de tokens, pour un modèle absent de la grille
     * (`apps/worker/src/ai/pricing.ts`). Les modèles de la grille ont leur propre tarif.
     */
    AI_PRICE_INPUT_USD_PER_MTOK: z.coerce.number().min(0).default(2),
    AI_PRICE_OUTPUT_USD_PER_MTOK: z.coerce.number().min(0).default(10),
    /** Sentry (erreurs) : désactivé sans DSN. */
    SENTRY_DSN: optionalString.pipe(z.url().optional()),
    SENTRY_ENVIRONMENT: optionalString,
    /** Version déployée (SHA de l'image), posée par le build Docker. */
    APP_VERSION: optionalString,
    LOG_LEVEL: optionalString,
    /** Port interne de la sonde de santé du worker (healthcheck Docker), jamais exposé. */
    WORKER_HEALTH_PORT: z.coerce.number().int().positive().default(3001),
    /**
     * CDN devant les sous-domaines des sites (`*.<domaine>`) : `log` (aucun CDN, purge
     * journalisée) ou `cloudflare` (purge par nom d'hôte, avec le jeton et la zone).
     */
    CDN_PROVIDER: z.enum(['log', 'cloudflare']).default('log'),
    CLOUDFLARE_API_TOKEN: optionalString,
    CLOUDFLARE_ZONE_ID: optionalString,
    /** Domaine de la zone Cloudflare (`vitrio.fr`) : seuls ses sous-domaines sont purgés. */
    CDN_ZONE_DOMAIN: optionalString,
  })
  .transform((env) => ({
    ...env,
    TOKEN_ENCRYPTION_KEY:
      env.TOKEN_ENCRYPTION_KEY ?? (env.NODE_ENV === 'production' ? '' : DEV_TOKEN_ENCRYPTION_KEY),
    INTERNAL_API_TOKEN:
      env.INTERNAL_API_TOKEN ?? (env.NODE_ENV === 'production' ? '' : DEV_INTERNAL_API_TOKEN),
    INTERNAL_API_URL:
      env.INTERNAL_API_URL ?? (env.NODE_ENV === 'production' ? '' : 'http://localhost:3000/api'),
  }))
  .superRefine((env, ctx) => {
    checkStorageEnv(env, ctx);
    checkDomainsEnv(env, ctx);
    if (env.CDN_PROVIDER === 'cloudflare') {
      for (const key of [
        'CLOUDFLARE_API_TOKEN',
        'CLOUDFLARE_ZONE_ID',
        'CDN_ZONE_DOMAIN',
      ] as const) {
        if (!env[key]) {
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: `${key} est obligatoire avec CDN_PROVIDER=cloudflare.`,
          });
        }
      }
    }
    // Production : sans Stripe ni API interne, aucune inscription payée ne serait publiée.
    if (env.NODE_ENV === 'production') {
      for (const key of ['STRIPE_SECRET_KEY', 'INTERNAL_API_URL', 'INTERNAL_API_TOKEN'] as const) {
        if (!env[key]) {
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: `${key} est obligatoire en production (abonnements).`,
          });
        }
      }
    }
    if (env.GOOGLE_OAUTH_CLIENT_ID && !env.TOKEN_ENCRYPTION_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['TOKEN_ENCRYPTION_KEY'],
        message: 'TOKEN_ENCRYPTION_KEY est obligatoire en production avec Search Console.',
      });
    }
  });

export type WorkerEnv = z.infer<typeof workerEnvSchema>;

export function validateWorkerEnv(config: Record<string, unknown>): WorkerEnv {
  // Variable vide = non définie (Coolify et docker compose transmettent `""` pour une variable
  // optionnelle non renseignée).
  const defined = Object.fromEntries(Object.entries(config).filter(([, value]) => value !== ''));
  const result = workerEnvSchema.safeParse(defined);
  if (!result.success) {
    throw new Error(`Configuration invalide :\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
