import { defineConfig } from '@playwright/test';
import base from './playwright.config';

// Tournage de la vidéo de démonstration de la landing (`pnpm nx demo-video e2e`), jamais lancé
// avec les tests. Mêmes serveurs que les tests, sauf l'API : sous-domaines en `weboria.fr` pour
// que la vidéo montre les adresses de production. Chromium résout `*.weboria.fr` en local.
// La clé Claude du .env est gardée si elle existe (vrais textes rédigés par l'IA).
const DEMO_DOMAIN = 'weboria.fr';
// Build de production des sites : le serveur de dev (Vite) refuse les hôtes inconnus.
export const DEMO_SITES_PORT = 4310;

export default defineConfig({
  ...base,
  testDir: './src/demo',
  testIgnore: [],
  globalSetup: './src/demo/reset.ts',
  timeout: 300_000,
  outputDir: '../../dist/demo-video/raw',
  use: {
    ...base.use,
    viewport: { width: 1280, height: 720 },
    video: { mode: 'on', size: { width: 1280, height: 720 } },
    launchOptions: {
      args: [`--host-resolver-rules=MAP *.${DEMO_DOMAIN} 127.0.0.1`],
    },
  },
  // 0 : api, 1 : worker, 2 : dashboard, 3 : sites (voir playwright.config.ts).
  webServer: (Array.isArray(base.webServer) ? base.webServer : []).map((server, index) => {
    if (index === 3) {
      return {
        command: `pnpm nx build sites && PORT=${DEMO_SITES_PORT} node dist/apps/sites/server/server.mjs`,
        cwd: '../..',
        port: DEMO_SITES_PORT,
        reuseExistingServer: false,
        timeout: 180_000,
      };
    }
    if (index > 1) return server;
    const env: Record<string, string> = { ...server.env };
    delete env['ANTHROPIC_API_KEY'];
    if (index === 0) env['SITES_BASE_DOMAIN'] = DEMO_DOMAIN;
    return { ...server, env };
  }),
});
