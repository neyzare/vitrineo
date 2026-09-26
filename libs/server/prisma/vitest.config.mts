import swc from 'unplugin-swc';
import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: import.meta.dirname,
  cacheDir: '../../../node_modules/.vite/libs/server/prisma',
  plugins: [
    nxViteTsPaths(),
    // SWC : Vitest (esbuild) n'émet pas les métadonnées de décorateurs dont Nest a besoin.
    swc.vite({ module: { type: 'es6' } }),
  ],
  test: {
    name: 'server-prisma',
    watch: false,
    globals: true,
    environment: 'node',
    include: ['src/**/*.spec.ts'],
    passWithNoTests: true,
    reporters: ['default'],
    coverage: {
      reportsDirectory: '../../../coverage/libs/server/prisma',
      provider: 'v8' as const,
    },
  },
});
