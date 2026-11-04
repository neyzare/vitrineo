import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { nav, newAccount, onboard, signUp } from './support';

// Contrôles axe (WCAG 2 A et AA) sur les écrans principaux. Échec sur les violations
// `serious` et `critical` ; toutes les violations sont résumées dans reports/axe.json.

const LANDING_URL = 'http://localhost:4400';
const BLOCKING = new Set(['serious', 'critical']);

interface ScreenReport {
  screen: string;
  url: string;
  rulesPassed: number;
  violations: {
    rule: string;
    impact: string | null;
    count: number;
    help: string;
    targets: string[];
    html: string[];
    details: string[];
  }[];
}
const reports: ScreenReport[] = [];

async function audit(page: Page, screen: string): Promise<void> {
  // Les animations d'entrée faussent le calcul des contrastes.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // Transitions CSS en cours (couleur des boutons) : mesurées à mi-chemin sinon.
  await page.evaluate(() =>
    Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => null))),
  );
  const { violations, passes } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze();
  const summary = violations.map((violation) => ({
    rule: violation.id,
    impact: violation.impact ?? null,
    count: violation.nodes.length,
    help: violation.help,
    targets: violation.nodes.map((node) => node.target.join(' ')),
    html: violation.nodes.map((node) => node.html.slice(0, 200)),
    details: violation.nodes.map((node) => node.failureSummary ?? ''),
  }));
  reports.push({ screen, url: page.url(), rulesPassed: passes.length, violations: summary });
  const blocking = summary.filter((violation) => BLOCKING.has(violation.impact ?? ''));
  // Soft : un écran en échec n'empêche pas d'auditer les suivants.
  expect.soft(blocking, `violations serious/critical sur « ${screen} »`).toEqual([]);
}

test('écrans principaux sans violation axe serious/critical', async ({ page }) => {
  const account = newAccount();
  let siteUrl = '';
  try {
    await test.step('connexion', async () => {
      await page.goto('/connexion');
      await expect(page.getByRole('button', { name: 'Se connecter' })).toBeVisible();
      await audit(page, 'connexion');
    });

    await test.step('création de compte', async () => {
      await page.goto('/creer-mon-site');
      await expect(page.getByRole('button', { name: 'Créer mon compte' })).toBeVisible();
      await audit(page, 'création de compte');
    });

    await test.step('inscription (métier)', async () => {
      await signUp(page, account);
      await audit(page, 'inscription (métier)');
    });

    await test.step('inscription (succès)', async () => {
      siteUrl = await onboard(page, account);
      await audit(page, 'inscription (succès)');
    });

    await test.step('accueil', async () => {
      // Navigation dans l'application (voir support.ts : `nav`).
      await page.getByRole('link', { name: 'Aller à mon tableau de bord' }).click();
      await expect(page.getByRole('heading', { level: 1, name: /^Bonjour/ })).toBeVisible();
      await audit(page, 'accueil');
    });

    await test.step('prospects', async () => {
      await nav(page, 'Prospects', '/prospects');
      await expect(page.getByRole('heading', { level: 1, name: 'Prospects' })).toBeVisible();
      await audit(page, 'prospects');
    });

    await test.step('éditeur de site', async () => {
      await nav(page, 'Mon site', '/mon-site');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await audit(page, 'éditeur de site');
    });

    await test.step('paramètres', async () => {
      await nav(page, 'Paramètres', '/parametres');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await audit(page, 'paramètres');
    });

    await test.step('site client', async () => {
      await page.goto(siteUrl);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await audit(page, 'site client');
    });

    await test.step('landing', async () => {
      const reachable = await page.request
        .get(LANDING_URL, { timeout: 5_000 })
        .then((response) => response.ok())
        .catch(() => false);
      if (!reachable) {
        test.info().annotations.push({
          type: 'skip',
          description: `landing non servie sur ${LANDING_URL} (pnpm nx serve landing)`,
        });
        return;
      }
      await page.goto(LANDING_URL);
      await audit(page, 'landing');
    });
  } finally {
    const dir = join(__dirname, '..', 'reports');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'axe.json'), `${JSON.stringify(reports, null, 2)}\n`);
  }
});

// Passage au clavier : chaque action se fait à la touche Entrée, et le focus suit le contenu
// (titre de l'étape suivante, premier champ à corriger, formulaire de section ouvert).
test('assistant et éditeur utilisables au clavier, le focus suit le contenu', async ({ page }) => {
  const account = newAccount();
  const press = async (name: string | RegExp) => {
    await page.getByRole('button', { name }).first().focus();
    await page.keyboard.press('Enter');
  };
  const focused = () => page.locator(':focus');

  await signUp(page, account);
  await press(/^Plombier/);
  await press('Continuer');
  await expect(page).toHaveURL(/\/inscription\/activite$/);
  await expect(focused()).toHaveText('Parlez-nous de votre activité');

  // Réponses manquantes : focus sur le premier champ, relié à son message d'erreur.
  await press('Continuer');
  const name = page.getByLabel('Nom de votre entreprise', { exact: true });
  await expect(name).toBeFocused();
  await expect(name).toHaveAttribute('aria-invalid', 'true');
  await expect(name).toHaveAccessibleDescription(/.+/);

  // Retour arrière : focus sur le titre de l'étape Métier.
  await page.getByRole('link', { name: 'Retour' }).focus();
  await page.keyboard.press('Enter');
  await expect(focused()).toHaveText('Quel est votre métier ?');

  await onboard(page, account);
  await page.getByRole('link', { name: 'Aller à mon tableau de bord' }).click();
  await nav(page, 'Mon site', '/mon-site');
  await press(/^Nos services/);
  await expect(focused()).toHaveText('Nos services');
  await press('Fermer Nos services');
  await expect(page.getByRole('button', { name: /^Nos services/ })).toBeFocused();
});
