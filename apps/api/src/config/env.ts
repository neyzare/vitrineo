import { DEV_INTERNAL_API_TOKEN } from '@vitrio/shared-types';
import { z } from 'zod';

const optionalString = z
  .string()
  .optional()
  .transform((value) => (value ? value : undefined));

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
     * Jeton partagé avec le SSR de apps/sites pour l'API interne (`/api/internal/*`).
     * Défense en profondeur : ces routes ne sont de toute façon pas exposées par le proxy.
     * Obligatoire en production ; valeur de développement sinon.
     */
    INTERNAL_API_TOKEN: optionalString.pipe(z.string().min(32).optional()),
    /**
     * Cloudflare Turnstile (anti-spam du formulaire des sites). Obligatoire en production ;
     * vide hors production : vérification ignorée.
     */
    TURNSTILE_SECRET_KEY: optionalString,
    /** Demandes acceptées par IP de visiteur sur 10 minutes (formulaire des sites). */
    LEAD_FORM_LIMIT_PER_IP: z.coerce.number().int().positive().default(5),
    /** URL publique du stockage des images : seules ses images sont servies sur les sites. */
    S3_PUBLIC_URL: optionalString.pipe(z.url({ protocol: /^https$/ }).optional()),
  })
  .transform((env) => ({
    ...env,
    INTERNAL_API_TOKEN:
      env.INTERNAL_API_TOKEN ?? (env.NODE_ENV === 'production' ? '' : DEV_INTERNAL_API_TOKEN),
  }))
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && !env.TURNSTILE_SECRET_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['TURNSTILE_SECRET_KEY'],
        message: 'TURNSTILE_SECRET_KEY est obligatoire en production (formulaire des sites).',
      });
    }
    if (env.NODE_ENV === 'production' && !env.INTERNAL_API_TOKEN) {
      ctx.addIssue({
        code: 'custom',
        path: ['INTERNAL_API_TOKEN'],
        message: 'INTERNAL_API_TOKEN est obligatoire en production (32 caractères au moins).',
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
  const result = apiEnvSchema.safeParse(config);
  if (!result.success) {
    throw new Error(`Configuration invalide :\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
