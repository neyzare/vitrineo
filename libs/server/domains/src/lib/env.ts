import { z } from 'zod';

const optional = z
  .string()
  .optional()
  .transform((value) => value || undefined);

/**
 * Variables des noms de domaine, communes à l'API et au worker (voir .env.example).
 *
 * - `DOMAINS_REGISTRAR` : `sandbox` (aucun achat réel, DNS simulés pour les noms en `.test`)
 *   ou `ovh` (API OVHcloud, obligatoire en production) ;
 * - `SITES_INGRESS_*` : où pointent les domaines des clients (proxy Caddy devant apps/sites).
 */
export const domainsEnvShape = {
  DOMAINS_REGISTRAR: z.enum(['sandbox', 'ovh']).default('sandbox'),
  OVH_ENDPOINT: z.enum(['ovh-eu', 'ovh-ca']).default('ovh-eu'),
  OVH_APP_KEY: optional,
  OVH_APP_SECRET: optional,
  OVH_CONSUMER_KEY: optional,
  /** Prix annuel HT maximal d'un domaine inclus dans la formule, en centimes. */
  DOMAIN_PRICE_CAP_CENTS: z.coerce.number().int().min(0).default(1500),
  /** Extensions proposées à l'achat, dans l'ordre d'affichage. */
  DOMAIN_TLDS: z
    .string()
    .default('fr,com')
    .transform((value) =>
      value
        .split(',')
        .map((tld) => tld.trim().toLowerCase().replace(/^\./, ''))
        .filter(Boolean),
    )
    .pipe(z.array(z.string().regex(/^[a-z]{2,63}$/)).min(1)),
  /** Adresse IPv4 publique du proxy des sites (enregistrement A des domaines reliés). */
  SITES_INGRESS_IPV4: z.ipv4().default('127.0.0.1'),
  /** Adresse IPv6 publique du proxy des sites (facultative). */
  SITES_INGRESS_IPV6: optional.pipe(z.ipv6().optional()),
  /** Cible des CNAME (`www`, sous-domaine d'un client) : `sites.weboria.fr`. */
  SITES_CNAME_TARGET: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9.-]+$/)
    .default('sites.localhost'),
};

export type DomainsEnv = z.infer<z.ZodObject<typeof domainsEnvShape>>;

/** Contrôles de cohérence, à appeler depuis le `superRefine` du schéma d'environnement. */
export function checkDomainsEnv(env: DomainsEnv & { NODE_ENV: string }, ctx: z.RefinementCtx) {
  if (env.DOMAINS_REGISTRAR === 'ovh') {
    for (const key of ['OVH_APP_KEY', 'OVH_APP_SECRET', 'OVH_CONSUMER_KEY'] as const) {
      if (!env[key]) {
        ctx.addIssue({
          code: 'custom',
          path: [key],
          message: `${key} est obligatoire avec DOMAINS_REGISTRAR=ovh.`,
        });
      }
    }
  }
  if (env.NODE_ENV !== 'production') return;
  if (env.DOMAINS_REGISTRAR !== 'ovh') {
    ctx.addIssue({
      code: 'custom',
      path: ['DOMAINS_REGISTRAR'],
      message:
        'DOMAINS_REGISTRAR=ovh est obligatoire en production (le bac à sable n’achète rien).',
    });
  }
  if (env.SITES_INGRESS_IPV4 === '127.0.0.1' || !env.SITES_CNAME_TARGET.includes('.')) {
    ctx.addIssue({
      code: 'custom',
      path: ['SITES_INGRESS_IPV4'],
      message: 'SITES_INGRESS_IPV4 et SITES_CNAME_TARGET sont obligatoires en production.',
    });
  }
}

/** Où pointent les domaines des clients. */
export interface Ingress {
  ipv4: string;
  ipv6: string | null;
  cnameTarget: string;
}

export function ingressFrom(env: DomainsEnv): Ingress {
  return {
    ipv4: env.SITES_INGRESS_IPV4,
    ipv6: env.SITES_INGRESS_IPV6 ?? null,
    cnameTarget: env.SITES_CNAME_TARGET,
  };
}
