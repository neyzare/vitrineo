import { expect, type APIRequestContext, type Page } from '@playwright/test';

export const MAILPIT_API = 'http://localhost:8025/api/v1';
export const PASSWORD = 'Motdepasse-solide-2026';

export interface Account {
  email: string;
  company: string;
}

export function newAccount(): Account {
  const id = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
  return { email: `e2e-${id}@example.com`, company: `E2E Plomberie ${id}` };
}

/** Écran « Créer mon compte » : arrive sur la première étape de l'inscription. */
export async function signUp(page: Page, account: Account): Promise<void> {
  await page.goto('/creer-mon-site');
  await page.getByLabel('Prénom').fill('Jean');
  await page.getByLabel('Nom', { exact: true }).fill('Dupont');
  await page.getByLabel('Adresse e-mail').fill(account.email);
  await page.getByLabel('Mot de passe').fill(PASSWORD);
  await page.getByRole('button', { name: 'Créer mon compte' }).click();
  await expect(page).toHaveURL(/\/inscription\/metier$/);
}

/** Assistant `/inscription/*` en 6 étapes, formule Pro, adresse gratuite. Renvoie l'hôte du site. */
export async function onboard(page: Page, account: Account): Promise<string> {
  const next = () => page.getByRole('button', { name: 'Continuer' }).click();

  // 1. Métier
  await expect(
    page.getByRole('heading', { level: 1, name: 'Quel est votre métier ?' }),
  ).toBeVisible();
  await page.getByRole('button', { name: /^Plombier/ }).click();
  await next();

  // 2. Activité et mentions légales (SIRET valide selon la clé de Luhn, saisie manuelle du reste)
  await expect(page).toHaveURL(/\/inscription\/activite$/);
  const fill = (label: string, value: string) =>
    page.getByLabel(label, { exact: true }).fill(value);
  await fill('Nom de votre entreprise', account.company);
  await fill('Téléphone affiché', '02 38 00 00 00');
  await fill('Ville et zone d’intervention', 'Orléans et 20 km autour');
  await fill('SIRET', '73282932000074');
  await fill('Raison sociale', account.company);
  await fill('Forme juridique', 'EI');
  await fill('Dirigeant', 'Jean Dupont');
  await fill('Adresse', '1 rue de la Paix');
  await fill('Code postal', '45000');
  await fill('Ville', 'Orléans');
  await next();

  // 3. Style
  await expect(page).toHaveURL(/\/inscription\/style$/);
  await page.getByRole('button', { name: 'Bleu roi' }).click();
  await expect(page.getByRole('button', { name: 'Bleu roi' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await next();

  // 4. Domaine : sous-domaine gratuit
  await expect(page).toHaveURL(/\/inscription\/domaine$/);
  await page.getByRole('radio', { name: /Adresse gratuite/ }).check();
  await next();

  // 5. Formule : Pro (prospects inclus), mise en ligne gratuite sans Stripe
  await expect(page).toHaveURL(/\/inscription\/formule$/);
  await page.getByRole('radio', { name: /^Pro / }).check();
  await page.getByRole('checkbox', { name: /J’accepte les conditions générales/ }).check();
  await page.getByRole('button', { name: 'Mettre mon site en ligne' }).click();

  // 6. Succès
  await expect(page).toHaveURL(/\/inscription\/succes$/, { timeout: 60_000 });
  await expect(
    page.getByRole('heading', { level: 1, name: 'Votre site est en ligne' }),
  ).toBeVisible();
  const link = page.getByRole('link', { name: /\.localhost \(nouvel onglet\)$/ });
  const href = await link.getAttribute('href');
  expect(href).toMatch(/^http:\/\/[a-z0-9-]+\.localhost:4300\/?$/);
  return href as string;
}

interface MailpitMessage {
  ID: string;
  Subject: string;
  To: { Address: string }[];
}

/** Attend un e-mail adressé à `to` dans Mailpit et le renvoie. */
export async function waitForMail(
  request: APIRequestContext,
  to: string,
  subject: RegExp,
): Promise<MailpitMessage> {
  let found: MailpitMessage | undefined;
  await expect
    .poll(
      async () => {
        const response = await request.get(`${MAILPIT_API}/search`, {
          params: { query: `to:"${to}"` },
        });
        const { messages } = (await response.json()) as { messages: MailpitMessage[] };
        found = messages.find((message) => subject.test(message.Subject));
        return Boolean(found);
      },
      { timeout: 30_000, message: `e-mail « ${subject} » pour ${to}` },
    )
    .toBe(true);
  return found as MailpitMessage;
}

/**
 * Lien de la navigation principale du tableau de bord, sans recharger la page.
 *
 * Contournement : chaque chargement complet appelle GET /api/auth/me, limité à tort à
 * AUTH_RATE_LIMIT_PER_MINUTE (10) par IP. Au-delà, le 429 est lu comme « pas de session » et
 * renvoie vers /connexion (voir le test fixme de journey.spec.ts).
 */
export async function nav(page: Page, name: string, path: string): Promise<void> {
  await page
    .getByRole('navigation', { name: 'Navigation principale' })
    .getByRole('link', { name })
    .click();
  await expect(page).toHaveURL(new RegExp(`${path}$`));
}
