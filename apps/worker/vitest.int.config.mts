import swc from 'unplugin-swc';
import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin';
import { defineConfig } from 'vitest/config';
import { INT_ENV } from './int/int-env';

/**
 * Tests d'intégration du worker : le SQL brut (écriture des statistiques, agrégation
 * quotidienne) sur une vraie base PostgreSQL (`weboria_worker_test`, recréée à chaque
 * lancement). Services requis : `docker compose up -d`.
 */
export default defineConfig({
  root: import.meta.dirname,
  cacheDir: '../../node_modules/.vite/apps/worker-int',
  plugins: [nxViteTsPaths(), swc.vite({ module: { type: 'es6' } })],
  test: {
    name: 'worker-int',
    watch: false,
    globals: true,
    environment: 'node',
    include: ['int/**/*.int-spec.ts'],
    globalSetup: ['int/global-setup.ts'],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
    env: { ...INT_ENV },
    reporters: ['default'],
  },
});
