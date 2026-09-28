/**
 * Variables des tests d'intégration du worker (vraie base PostgreSQL, sans Redis), partagées
 * par vitest.int.config.mts et global-setup.ts. Base distincte de celle des e2e de l'API :
 * les deux suites peuvent tourner en même temps. Surchargeable par E2E_WORKER_DATABASE_URL.
 */
export const INT_ENV = {
  NODE_ENV: 'test',
  DATABASE_URL:
    process.env['E2E_WORKER_DATABASE_URL'] ??
    'postgresql://vitrio:vitrio@localhost:5433/vitrio_worker_test',
} as const;
