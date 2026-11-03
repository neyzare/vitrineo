import swc from 'unplugin-swc';
import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin';
import { defineConfig } from 'vitest/config';
import { E2E_ENV } from './e2e/e2e-env';

/**
 * Tests e2e de l'API : vraie base PostgreSQL (`weboria_test`, recréée à chaque lancement) et
 * Redis (base 15). Services requis : `docker compose up -d`.
 */
export default defineConfig({
  root: import.meta.dirname,
  cacheDir: '../../node_modules/.vite/apps/api-e2e',
  plugins: [nxViteTsPaths(), swc.vite({ module: { type: 'es6' } })],
  test: {
    name: 'api-e2e',
    watch: false,
    globals: true,
    environment: 'node',
    include: ['e2e/**/*.e2e-spec.ts'],
    globalSetup: ['e2e/global-setup.ts'],
    // Une seule base partagée : les fichiers passent l'un après l'autre.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
    env: { ...E2E_ENV },
    reporters: ['default'],
  },
});
