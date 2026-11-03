import { test } from '@playwright/test';
import { DEMO_SITES_PORT } from '../../playwright.demo.config';

// Miniatures de la page /modeles de la landing : le haut de chaque site d'exemple
// (`modele-<id>.weboria.fr`, servi par le build de production des sites).
// Lancement : `pnpm nx model-thumbnails e2e`, puis commiter apps/landing/public/modeles/.

// Identifiants de SITE_MODELS (libs/shared/site-schema) : le projet e2e n'importe pas les libs.
const MODEL_IDS = [
  'socle',
  'eclat',
  'clair',
  'editorial',
  'noir',
  'bistrot',
  'prestige',
  'galerie',
  'horizon',
];

for (const id of MODEL_IDS) {
  test(`miniature du modèle ${id}`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`http://modele-${id}.weboria.fr:${DEMO_SITES_PORT}/`, {
      waitUntil: 'networkidle',
    });
    await page.screenshot({
      path: `apps/landing/public/modeles/${id}.jpg`,
      type: 'jpeg',
      quality: 70,
    });
  });
}
