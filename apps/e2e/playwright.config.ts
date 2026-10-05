import { defineConfig, devices } from '@playwright/test';

// Parcours de bout en bout sur la pile locale (docker compose up -d : Postgres, Redis, Mailpit).
// Stripe et Claude sont forcés à « non configurés » : mise en ligne gratuite et textes par défaut
// du métier, quel que soit le .env (déterministe et sans coût).
const offline = { STRIPE_SECRET_KEY: '', STRIPE_WEBHOOK_SECRET: '', ANTHROPIC_API_KEY: '' };
// Toutes les requêtes viennent de la même IP : la limite par IP de /api/auth (10 par minute)
// serait atteinte en un seul passage, d'autant que GET /auth/me y est soumis à tort
// (voir le test fixme de journey.spec.ts). 60 garde ce test significatif.
export const AUTH_RATE_LIMIT_PER_MINUTE = 60;

export default defineConfig({
  testDir: './src',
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
      reuseExistingServer: true,
      timeout: 180_000,
    },
    {
      command: 'pnpm nx build worker && node dist/apps/worker/main.js',
      cwd: '../..',
      url: 'http://127.0.0.1:3001/health',
      env: offline,
      reuseExistingServer: true,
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
