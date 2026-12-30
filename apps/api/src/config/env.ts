import { checkDomainsEnv, domainsEnvShape } from '@vitrio/server-domains';
import { DEV_TOKEN_ENCRYPTION_KEY } from '@vitrio/server-crypto';
import { checkStorageEnv, storageEnvShape } from '@vitrio/server-storage';
import { DEV_INTERNAL_API_TOKEN } from '@vitrio/shared-types';
import { z } from 'zod';

/** Valeur de développement de IP_HASH_SECRET (jamais en production). */
const DEV_IP_HASH_SECRET = 'dev-ip-hash-secret-vitrio-not-for-production';

/** Valeur de développement de PREVIEW_TOKEN_SECRET (jamais en production). */
const DEV_PREVIEW_TOKEN_SECRET = 'dev-preview-token-secret-vitrio-not-for-production';

const optionalString = z
  .string()
  .optional()
  .transform((value) => (value ? value : undefined));

/**
 * Jeton interne : 32 caractères au moins, sûrs dans une URL. Caddy l'envoie dans la query de
 * `ask` : un `+` (base64) y serait décodé en espace et tous les certificats seraient refusés.
 * Générer avec `openssl rand -hex 32`.
 */
const internalToken = z
  .string()
  .min(32)
  .regex(/^[A-Za-z0-9_-]+$/, 'Lettres, chiffres, « - » et « _ » seulement (openssl rand -hex 32).');

/** Variables d'environnement de l'API, validées au démarrage (fail fast). */
export const apiEnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(3000),
    DATABASE_URL: z.url(),
    REDIS_URL: z.url(),
    /** Origine du dashboard : CORS, contrôle d'Origin (CSRF) et redirections après connexion. */
    APP_URL: z.url().transform((url) => new URL(url).origin),
    /**
     * Nombre de proxys de confiance devant l'API (Caddy, CDN) : l'IP du client est lue dans
     * X-Forwarded-For à cette profondeur. 0 en local ; ne jamais mettre plus que la réalité,
     * sinon l'en-tête devient falsifiable et le rate limiting contournable.
     */
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
    /** Requêtes par minute et par IP sur les routes d'authentification. */
    AUTH_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(10),
    /** Échecs de connexion tolérés par e-mail sur 15 minutes (brute force réparti sur plusieurs IP). */
    LOGIN_FAILURES_LIMIT: z.coerce.number().int().positive().default(10),
    /** « Continuer avec Google » : les trois variables ensemble, ou aucune. */
    GOOGLE_OAUTH_CLIENT_ID: optionalString,
    GOOGLE_OAUTH_CLIENT_SECRET: optionalString,
    GOOGLE_AUTH_REDIRECT_URI: optionalString.pipe(z.url().optional()),
    /**
     * Retour de Google après la connexion de Search Console (`…/api/integrations/google/callback`).
     * Avec GOOGLE_OAUTH_CLIENT_ID et GOOGLE_OAUTH_CLIENT_SECRET ; sans eux : intégration masquée.
     */
    GOOGLE_OAUTH_REDIRECT_URI: optionalString.pipe(z.url().optional()),
    /**
     * Chiffrement des jetons OAuth stockés (AES-256-GCM) : 32 octets en base64. Obligatoire en
     * production dès que Search Console est configuré ; clé de développement sinon.
     */
    TOKEN_ENCRYPTION_KEY: optionalString,
    TOKEN_ENCRYPTION_KEY_VERSION: z.coerce.number().int().positive().default(1),
    /** Anciennes clés gardées pour déchiffrer après une rotation (`1:<base64>,2:<base64>`). */
    TOKEN_ENCRYPTION_OLD_KEYS: optionalString,
    /**
     * Jeton partagé avec le SSR de apps/sites pour l'API interne (`/api/internal/*`).
     * Défense en profondeur : ces routes ne sont de toute façon pas exposées par le proxy.
     * Obligatoire en production ; valeur de développement sinon.
     */
    INTERNAL_API_TOKEN: optionalString.pipe(internalToken.optional()),
    /**
     * Rotation du jeton interne sans coupure : nouveau jeton accepté en plus de l'ancien pendant
     * la bascule (Caddy, sites et API ne redémarrent pas au même instant). Voir docs/exploitation.md.
     */
    INTERNAL_API_TOKEN_NEXT: optionalString.pipe(internalToken.optional()),
    /** Sentry (erreurs) : désactivé sans DSN. Environnement : `production`, `preproduction`. */
    SENTRY_DSN: optionalString.pipe(z.url().optional()),
    SENTRY_ENVIRONMENT: optionalString,
    /** Version déployée (SHA de l'image), posée par le build Docker. */
    APP_VERSION: optionalString,
    /** Niveau des journaux pino (`info` en production, `debug` sinon). */
    LOG_LEVEL: optionalString,
    /**
     * Cloudflare Turnstile (anti-spam du formulaire des sites). Obligatoire en production ;
     * vide hors production : vérification ignorée.
     */
    TURNSTILE_SECRET_KEY: optionalString,
    /**
     * Clé HMAC des empreintes d'IP des visiteurs (limites de débit du formulaire et des
     * statistiques) : sans secret, l'empreinte d'une IPv4 se retrouve par force brute. Distincte
     * du jeton interne. Obligatoire en production (32 caractères au moins).
     */
    IP_HASH_SECRET: optionalString.pipe(z.string().min(32).optional()),
    /** Demandes acceptées par IP de visiteur sur 10 minutes (formulaire des sites). */
    LEAD_FORM_LIMIT_PER_IP: z.coerce.number().int().positive().default(5),
    /** Stockage des photos (S3_*, voir libs/server/storage) ; sans lui, envoi de photos désactivé. */
    ...storageEnvShape,
    /**
     * Clé HMAC des liens d'aperçu du brouillon (éditeur « Mon site »). Distincte des autres
     * secrets. Obligatoire en production (32 caractères au moins).
     */
    PREVIEW_TOKEN_SECRET: optionalString.pipe(z.string().min(32).optional()),
    /**
     * Adresse de l'aperçu des brouillons, servie par apps/sites sur un hôte dédié
     * (production : `https://apercu.vitrio.fr`). En local : `http://apercu.localhost:4300`.
     */
    SITES_PREVIEW_URL: z
      .url({ protocol: /^https?$/ })
      .default('http://apercu.localhost:4300')
      .transform((url) => new URL(url).origin),
    /**
     * Domaine des sous-domaines gratuits (`<slug>.vitrio.fr`). En local, `localhost` : le site
     * répond sur `http://<slug>.localhost:4300`.
     */
    SITES_BASE_DOMAIN: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9.-]+$/)
      .default('localhost'),
    /** Port public des sites (4300 en local, vide derrière le proxy en production). */
    SITES_PUBLIC_PORT: z.coerce.number().int().positive().optional(),
    /**
     * Mise en ligne sans paiement à la fin de l'onboarding : développement sans Stripe
     * uniquement. Refusée en production et dès que Stripe est configuré.
     */
    ONBOARDING_FREE_LAUNCH: z.enum(['true', 'false']).optional(),
    /** Noms de domaine : registrar, plafond du domaine inclus, proxy des sites. */
    ...domainsEnvShape,
    /** Abonnements Stripe (clé secrète et secret des webhooks, ensemble). */
    STRIPE_SECRET_KEY: optionalString,
    STRIPE_WEBHOOK_SECRET: optionalString,
    /**
     * Comptes de l'espace d'administration (`/admin`) : e-mails séparés par des virgules. Vide :
     * espace fermé à tous.
     */
    ADMIN_EMAILS: z
      .string()
      .default('')
      .transform((value) =>
        value
          .split(',')
          .map((email) => email.trim().toLowerCase())
          .filter(Boolean),
      ),
    /** Second facteur de l'administration (base32, `pnpm admin:totp`). Obligatoire en production. */
    ADMIN_TOTP_SECRET: optionalString.pipe(
      z
        .string()
        .regex(/^[A-Z2-7]{32,}$/, 'Secret base32 attendu (pnpm admin:totp).')
        .optional(),
    ),
    /** Générations IA par site pendant l'onboarding (chaque appel à Claude est payant). */
    AI_GENERATIONS_PER_SITE: z.coerce.number().int().positive().default(5),
    /** Coupe-circuit : générations IA par jour, tous sites confondus. */
    AI_DAILY_GENERATION_LIMIT: z.coerce.number().int().positive().default(500),
    /**
     * Annuaire des entreprises (pré-remplissage des mentions légales depuis le SIRET). Vide :
     * saisie manuelle uniquement.
     */
    SIRET_LOOKUP_URL: z
      .string()
      .default('https://recherche-entreprises.api.gouv.fr')
      .pipe(z.union([z.literal(''), z.url({ protocol: /^https?$/ })])),
  })
  .transform((env) => ({
    ...env,
    INTERNAL_API_TOKEN:
      env.INTERNAL_API_TOKEN ?? (env.NODE_ENV === 'production' ? '' : DEV_INTERNAL_API_TOKEN),
    TOKEN_ENCRYPTION_KEY:
      env.TOKEN_ENCRYPTION_KEY ?? (env.NODE_ENV === 'production' ? '' : DEV_TOKEN_ENCRYPTION_KEY),
    IP_HASH_SECRET: env.IP_HASH_SECRET ?? (env.NODE_ENV === 'production' ? '' : DEV_IP_HASH_SECRET),
    PREVIEW_TOKEN_SECRET:
      env.PREVIEW_TOKEN_SECRET ?? (env.NODE_ENV === 'production' ? '' : DEV_PREVIEW_TOKEN_SECRET),
    ONBOARDING_FREE_LAUNCH: env.ONBOARDING_FREE_LAUNCH
      ? env.ONBOARDING_FREE_LAUNCH === 'true'
      : env.NODE_ENV !== 'production' && !env.STRIPE_SECRET_KEY,
  }))
  .superRefine((env, ctx) => {
    checkStorageEnv(env, ctx);
    checkDomainsEnv(env, ctx);
    if (!!env.STRIPE_SECRET_KEY !== !!env.STRIPE_WEBHOOK_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['STRIPE_WEBHOOK_SECRET'],
        message: 'STRIPE_SECRET_KEY et STRIPE_WEBHOOK_SECRET vont ensemble.',
      });
    }
    if (env.NODE_ENV === 'production' && !env.STRIPE_SECRET_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['STRIPE_SECRET_KEY'],
        message: 'STRIPE_SECRET_KEY est obligatoire en production (abonnements).',
      });
    }
    if (env.NODE_ENV === 'production' && env.ADMIN_EMAILS.length && !env.ADMIN_TOTP_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['ADMIN_TOTP_SECRET'],
        message: 'ADMIN_TOTP_SECRET est obligatoire en production avec ADMIN_EMAILS.',
      });
    }
    // Mise en ligne gratuite : jamais en production ni à côté d'un paiement configuré.
    if (env.ONBOARDING_FREE_LAUNCH && (env.NODE_ENV === 'production' || env.STRIPE_SECRET_KEY)) {
      ctx.addIssue({
        code: 'custom',
        path: ['ONBOARDING_FREE_LAUNCH'],
        message: 'ONBOARDING_FREE_LAUNCH est réservé au développement sans Stripe.',
      });
    }
    if (env.NODE_ENV === 'production' && !env.PREVIEW_TOKEN_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['PREVIEW_TOKEN_SECRET'],
        message: 'PREVIEW_TOKEN_SECRET est obligatoire en production (32 caractères au moins).',
      });
    }
    if (env.NODE_ENV === 'production' && !env.SITES_PREVIEW_URL.startsWith('https://')) {
      ctx.addIssue({
        code: 'custom',
        path: ['SITES_PREVIEW_URL'],
        message: 'SITES_PREVIEW_URL doit être en https en production.',
      });
    }
    if (
      env.NODE_ENV === 'production' &&
      (env.SITES_BASE_DOMAIN === 'localhost' || !env.SITES_BASE_DOMAIN.includes('.'))
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['SITES_BASE_DOMAIN'],
        message: 'SITES_BASE_DOMAIN est obligatoire en production (ex. vitrio.fr).',
      });
    }
    if (env.NODE_ENV === 'production' && !env.TURNSTILE_SECRET_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['TURNSTILE_SECRET_KEY'],
        message: 'TURNSTILE_SECRET_KEY est obligatoire en production (formulaire des sites).',
      });
    }
    if (env.NODE_ENV === 'production' && !env.IP_HASH_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['IP_HASH_SECRET'],
        message: 'IP_HASH_SECRET est obligatoire en production (32 caractères au moins).',
      });
    }
    if (env.NODE_ENV === 'production' && !env.INTERNAL_API_TOKEN) {
      ctx.addIssue({
        code: 'custom',
        path: ['INTERNAL_API_TOKEN'],
        message: 'INTERNAL_API_TOKEN est obligatoire en production (32 caractères au moins).',
      });
    }
    // Search Console : actif seulement avec les trois variables Google (sinon masqué).
    const searchConsole =
      env.GOOGLE_OAUTH_REDIRECT_URI && env.GOOGLE_OAUTH_CLIENT_ID && env.GOOGLE_OAUTH_CLIENT_SECRET;
    if (searchConsole && !env.TOKEN_ENCRYPTION_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['TOKEN_ENCRYPTION_KEY'],
        message: 'TOKEN_ENCRYPTION_KEY est obligatoire en production avec Search Console.',
      });
    }
    const google = [
      env.GOOGLE_OAUTH_CLIENT_ID,
      env.GOOGLE_OAUTH_CLIENT_SECRET,
      env.GOOGLE_AUTH_REDIRECT_URI,
    ];
    const defined = google.filter(Boolean).length;
    if (defined > 0 && defined < google.length) {
      ctx.addIssue({
        code: 'custom',
        path: ['GOOGLE_OAUTH_CLIENT_ID'],
        message:
          'GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET et GOOGLE_AUTH_REDIRECT_URI vont ensemble.',
      });
    }
  });

export type ApiEnv = z.infer<typeof apiEnvSchema>;

export function validateApiEnv(config: Record<string, unknown>): ApiEnv {
  // Variable vide = non définie (Coolify et docker compose transmettent `""` pour une variable
  // optionnelle non renseignée), sauf SIRET_LOOKUP_URL, où le vide désactive l'annuaire.
  const defined = Object.fromEntries(
    Object.entries(config).filter(([key, value]) => value !== '' || key === 'SIRET_LOOKUP_URL'),
  );
  const result = apiEnvSchema.safeParse(defined);
  if (!result.success) {
    throw new Error(`Configuration invalide :\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
