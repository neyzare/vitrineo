import { defineConfig, devices } from '@playwright/test';

// Parcours de bout en bout sur la pile locale (docker compose up -d : Postgres, Redis, Mailpit).
// Services payants ou externes neutralisés quel que soit le .env : Stripe et Claude « non
// configurés » (mise en ligne gratuite, textes par défaut du métier), pas de SMS ni de Sentry,
// e-mails vers Mailpit. L'API et le worker sont toujours lancés par Playwright (jamais
// réutilisés) pour que ces valeurs s'appliquent. La base est celle de dev : chaque passage y
// laisse des comptes `e2e-*@example.com`.
const offline = {
  STRIPE_SECRET_KEY: '',
  STRIPE_WEBHOOK_SECRET: '',
  ANTHROPIC_API_KEY: '',
  BREVO_API_KEY: '',
  SENTRY_DSN: '',
  SMTP_HOST: 'localhost',
  SMTP_PORT: '1025',
  SMTP_USER: '',
  SMTP_PASSWORD: '',
};
// Toutes les requêtes viennent de la même IP : la limite par IP de /api/auth (10 par minute)
// serait atteinte en un seul passage.
const AUTH_RATE_LIMIT_PER_MINUTE = 60;

export default defineConfig({
  testDir: './src',
  // Tournage de la vidéo de la landing : playwright.demo.config.ts.
  testIgnore: 'demo/**',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env['CI'] ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4200',
    locale: 'fr-FR',
    trace: 'retain-on-failure',
    ...devices['Desktop Chrome'],
  },
  webServer: [
    {
      // Lancé hors de `nx serve` : Nx charge le .env dans le processus et écraserait `offline`.
      command: 'pnpm nx build api && node dist/apps/api/main.js',
      cwd: '../..',
      url: 'http://localhost:3000/api/health',
      env: { ...offline, AUTH_RATE_LIMIT_PER_MINUTE: String(AUTH_RATE_LIMIT_PER_MINUTE) },
      reuseExistingServer: false,
      timeout: 180_000,
    },
    {
      command: 'pnpm nx build worker && node dist/apps/worker/main.js',
      cwd: '../..',
      url: 'http://127.0.0.1:3001/health',
      env: offline,
      reuseExistingServer: false,
      timeout: 180_000,
    },
    {
      command: 'pnpm nx serve dashboard',
      cwd: '../..',
      url: 'http://localhost:4200',
      reuseExistingServer: true,
      timeout: 180_000,
    },
    {
      // Hôte inconnu = 404 : on attend le port, pas une URL.
      command: 'pnpm nx serve sites',
      cwd: '../..',
      port: 4300,
      reuseExistingServer: true,
      timeout: 180_000,
    },
  ],
});
