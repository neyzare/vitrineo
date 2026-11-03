import { expect, type Locator, type Page, test } from '@playwright/test';
import { DEMO_SITES_PORT } from '../../playwright.demo.config';
import { MAILPIT_API, nav, PASSWORD, waitForMail } from '../support';

// Vidéo de démonstration de la landing : le parcours de l'e2e, au rythme d'une personne, avec un
// pointeur visible (absent des vidéos Playwright) et une légende par étape.
// Lancement : `pnpm nx demo-video e2e`, puis `tools/demo/encode.sh` (voir ce fichier).

/** Pointeur et légende, réinjectés après chaque chargement complet de page. */
async function overlay(page: Page): Promise<void> {
  await page.evaluate(() => {
    if (document.getElementById('demo-cursor')) return;
    const cursor = document.createElement('div');
    cursor.id = 'demo-cursor';
    cursor.style.cssText =
      'position:fixed;left:640px;top:360px;width:22px;height:22px;margin:-11px 0 0 -11px;' +
      'border-radius:50%;background:rgba(15,23,42,.35);border:2px solid #fff;' +
      'box-shadow:0 1px 4px rgba(0,0,0,.4);z-index:2147483647;pointer-events:none;' +
      'transition:left .5s ease,top .5s ease,transform .15s ease';
    const caption = document.createElement('div');
    caption.id = 'demo-caption';
    caption.style.cssText =
      'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);max-width:80%;' +
      'padding:12px 22px;border-radius:14px;background:#0F172A;color:#fff;' +
      'font:600 20px/1.35 Figtree,system-ui,sans-serif;text-align:center;' +
      'box-shadow:0 8px 24px rgba(15,23,42,.25);z-index:2147483646;pointer-events:none;' +
      'transition:opacity .3s ease;opacity:0';
    document.body.append(caption, cursor);
  });
}

async function caption(page: Page, text: string): Promise<void> {
  await overlay(page);
  await page.evaluate((value) => {
    const element = document.getElementById('demo-caption') as HTMLElement;
    element.textContent = value;
    element.style.opacity = value ? '1' : '0';
  }, text);
}

async function pointAt(page: Page, target: Locator): Promise<void> {
  await overlay(page);
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  if (!box) return;
  await page.evaluate(
    ({ x, y }) => {
      const cursor = document.getElementById('demo-cursor') as HTMLElement;
      cursor.style.left = `${x}px`;
      cursor.style.top = `${y}px`;
    },
    { x: box.x + box.width / 2, y: box.y + box.height / 2 },
  );
  await page.waitForTimeout(550);
}

async function click(page: Page, target: Locator): Promise<void> {
  await pointAt(page, target);
  await page.evaluate(() => {
    const cursor = document.getElementById('demo-cursor') as HTMLElement;
    cursor.style.transform = 'scale(.7)';
    setTimeout(() => (cursor.style.transform = ''), 150);
  });
  await target.click();
}

/** Saisie lettre par lettre (`fast` : champs secondaires, remplis d'un coup). */
async function type(page: Page, target: Locator, text: string, fast = false): Promise<void> {
  await pointAt(page, target);
  await target.click();
  if (fast) await target.fill(text);
  else await target.pressSequentially(text, { delay: 45 });
}

const pause = (page: Page, ms = 1200) => page.waitForTimeout(ms);

test('vidéo de démonstration : de l’inscription au premier prospect', async ({ page }) => {
  const id = Date.now().toString(36);
  const email = `julien.durand.${id}@example.com`;
  const company = 'Plomberie Durand';
  // Le visiteur du site a déjà répondu au bandeau de consentement : il ne masque pas le formulaire.
  await page.addInitScript(() => {
    if (location.port !== '4200') {
      localStorage.setItem('weboria-consent', JSON.stringify({ a: 0, t: Date.now() }));
    }
  });
  const next = () => click(page, page.getByRole('button', { name: 'Continuer' }));
  const field = (label: string) => page.getByLabel(label, { exact: true });

  // Compte
  await page.goto('/creer-mon-site');
  await caption(page, 'Créez votre compte en 30 secondes');
  await type(page, page.getByLabel('Prénom'), 'Julien');
  await type(page, page.getByLabel('Nom', { exact: true }), 'Durand');
  await type(page, page.getByLabel('Adresse e-mail'), email);
  await type(page, page.getByLabel('Mot de passe'), PASSWORD, true);
  await click(page, page.getByRole('button', { name: 'Créer mon compte' }));

  // 1. Métier
  await expect(page).toHaveURL(/\/inscription\/metier$/);
  await caption(page, '1. Choisissez votre métier');
  await pause(page);
  await click(page, page.getByRole('button', { name: /^Plombier/ }));
  await pause(page, 800);
  await next();

  // 2. Activité
  await expect(page).toHaveURL(/\/inscription\/activite$/);
  await caption(page, '2. Décrivez votre activité, l’IA rédige vos textes');
  await type(page, field('Nom de votre entreprise'), company);
  await type(page, field('Téléphone affiché'), '02 38 54 12 90');
  await type(page, field('Ville et zone d’intervention'), 'Orléans et 20 km autour');
  await caption(page, 'Les mentions légales obligatoires sont intégrées au site');
  await type(page, field('SIRET'), '73282932000074', true);
  await type(page, field('Raison sociale'), company, true);
  await type(page, field('Forme juridique'), 'EI', true);
  await type(page, field('Dirigeant'), 'Julien Durand', true);
  await type(page, field('Adresse'), '12 rue Bannier', true);
  await type(page, field('Code postal'), '45000', true);
  await type(page, field('Ville'), 'Orléans', true);
  await pause(page, 800);
  await next();

  // 3. Style
  await expect(page).toHaveURL(/\/inscription\/style$/);
  await caption(page, '3. Choisissez les couleurs de votre site');
  await pause(page);
  await click(page, page.getByRole('button', { name: 'Bleu roi' }));
  await pause(page, 1500);
  await next();

  // 4. Domaine
  await expect(page).toHaveURL(/\/inscription\/domaine$/);
  await caption(page, '4. Votre adresse : gratuite ou votre propre nom de domaine');
  await pause(page);
  await click(page, page.getByRole('radio', { name: /Adresse gratuite/ }));
  await pause(page, 1500);
  await next();

  // 5. Formule
  await expect(page).toHaveURL(/\/inscription\/formule$/);
  await caption(page, '5. Choisissez votre formule');
  await pause(page);
  await click(page, page.getByRole('radio', { name: /^Pro / }));
  await click(page, page.getByRole('checkbox', { name: /J’accepte les conditions générales/ }));
  await pause(page, 800);
  await click(page, page.getByRole('button', { name: 'Mettre mon site en ligne' }));

  // 6. Succès
  await expect(page).toHaveURL(/\/inscription\/succes$/, { timeout: 60_000 });
  // Image d'aperçu de la vidéo : l'écran de succès, sans pointeur ni légende.
  await caption(page, '');
  const cursorVisibility = (value: string) =>
    page.evaluate((v) => {
      (document.getElementById('demo-cursor') as HTMLElement).style.visibility = v;
    }, value);
  await cursorVisibility('hidden');
  await pause(page, 1500);
  await page.screenshot({ path: 'dist/demo-video/poster.png' });
  await cursorVisibility('visible');
  await caption(page, 'Votre site est en ligne');
  await pause(page, 2500);
  const link = page.getByRole('link', { name: /\.weboria\.fr \(nouvel onglet\)$/ });
  const host = new URL((await link.getAttribute('href')) as string).hostname;
  await pointAt(page, link);
  await pause(page, 1000);

  // Le site public (port du serveur local, la barre d'adresse n'est pas filmée)
  await page.goto(`http://${host}:${DEMO_SITES_PORT}/`);
  await caption(page, 'Votre site, prêt à recevoir des demandes');
  await pause(page, 1500);
  for (let step = 0; step < 4; step++) {
    await page.mouse.wheel(0, 420);
    await pause(page, 700);
  }

  // Une demande de devis
  const form = page.getByRole('form', { name: 'Demander un devis' });
  await caption(page, 'Un client vous demande un devis');
  await type(page, form.getByLabel('Nom et prénom'), 'Marie Lefèvre');
  await type(page, form.getByLabel('Téléphone'), '06 12 34 56 78');
  await pointAt(page, form.getByLabel('Votre besoin'));
  await form.getByLabel('Votre besoin').selectOption('Chauffe-eau');
  await type(
    page,
    form.getByLabel('Votre message'),
    'Mon chauffe-eau fuit, pouvez-vous passer cette semaine ?',
  );
  await click(page, form.getByRole('button', { name: 'Envoyer ma demande' }));
  await expect(page).toHaveURL(/\/merci$/);
  await pause(page, 1200);

  // Adresse confirmée hors champ (lien reçu dans Mailpit) : pas de bandeau dans le tableau de bord.
  const mail = await waitForMail(page.request, email, /^Confirmez votre adresse/);
  const body = await page.request.get(`${MAILPIT_API}/message/${mail.ID}`);
  const { Text } = (await body.json()) as { Text: string };
  const token = decodeURIComponent(/jeton=([^\s&"<]+)/.exec(Text)?.[1] ?? '');
  const verified = await page.request.post('http://localhost:3000/api/auth/email/verify', {
    headers: { Origin: 'http://localhost:4200' },
    data: { token },
  });
  expect(verified.ok()).toBe(true);

  // Le prospect dans le tableau de bord
  await page.goto('/');
  await caption(page, 'Vous êtes prévenu par e-mail, la demande arrive dans votre espace');
  await pause(page, 1500);
  await pointAt(
    page,
    page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('link', {
      name: 'Prospects',
    }),
  );
  await nav(page, 'Prospects', '/prospects');
  await caption(page, 'Suivez chaque demande jusqu’au devis signé');
  const card = page
    .getByRole('region', { name: 'Nouveau' })
    .getByRole('button', { name: /Marie Lefèvre/ });
  await expect(card).toBeVisible();
  await pointAt(page, card);
  await pause(page, 3000);
  await caption(page, '');
  await pause(page, 500);
});
