/**
 * Variables des tests e2e, partagées par vitest.e2e.config.mts (processus de test) et
 * global-setup.ts (préparation). Surchargeables par E2E_DATABASE_URL et E2E_REDIS_URL (CI).
 */
export const E2E_ENV = {
  NODE_ENV: 'test',
  // Journaux muets pendant les tests (pino).
  LOG_LEVEL: 'silent',
  DATABASE_URL:
    process.env['E2E_DATABASE_URL'] ?? 'postgresql://vitrio:vitrio@localhost:5433/vitrio_test',
  REDIS_URL: process.env['E2E_REDIS_URL'] ?? 'redis://localhost:6379/15',
  APP_URL: 'http://localhost:4200',
  AUTH_RATE_LIMIT_PER_MINUTE: '1000',
  LOGIN_FAILURES_LIMIT: '5',
  GOOGLE_OAUTH_CLIENT_ID: '',
  GOOGLE_OAUTH_CLIENT_SECRET: '',
  GOOGLE_AUTH_REDIRECT_URI: '',
  // Jamais d'appel à l'annuaire public des entreprises pendant les tests.
  SIRET_LOOKUP_URL: '',
  SITES_BASE_DOMAIN: 'localhost',
  ONBOARDING_FREE_LAUNCH: 'true',
  // Indépendants du .env du développeur : sans Stripe (le test des abonnements fournit ses
  // clés factices), noms de domaine en bac à sable.
  STRIPE_SECRET_KEY: '',
  STRIPE_WEBHOOK_SECRET: '',
  DOMAINS_REGISTRAR: 'sandbox',
  OVH_APP_KEY: '',
  OVH_APP_SECRET: '',
  OVH_CONSUMER_KEY: '',
} as const;
