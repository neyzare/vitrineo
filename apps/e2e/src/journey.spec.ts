import { expect, test } from '@playwright/test';
import { AUTH_RATE_LIMIT_PER_MINUTE } from '../playwright.config';
import { MAILPIT_API, nav, newAccount, onboard, signUp, waitForMail } from './support';

test('inscription, mise en ligne, demande de devis, prospect et e-mail', async ({
  page,
  request,
}) => {
  const account = newAccount();
  const prospect = `Marie Prospect ${Date.now().toString(36)}`;

  await test.step('inscription et assistant en 6 étapes', async () => {
    await signUp(page, account);
    const siteUrl = await onboard(page, account);
    test.info().annotations.push({ type: 'site', description: siteUrl });

    await test.step('site public en ligne', async () => {
      await page.goto(siteUrl);
      await expect(
        page.getByRole('banner').getByRole('link', { name: account.company }),
      ).toBeVisible();
      await expect(
        page.getByRole('heading', { level: 1, name: 'Votre plombier à Orléans' }),
      ).toBeVisible();
    });
  });

  await test.step('formulaire de contact public', async () => {
    const form = page.getByRole('form', { name: 'Demander un devis' });
    await form.getByLabel('Nom et prénom').fill(prospect);
    await form.getByLabel('Téléphone').fill('06 12 34 56 78');
    await form.getByLabel('E-mail (facultatif)').fill('marie.prospect@example.com');
    await form.getByLabel('Votre besoin').selectOption('Chauffe-eau');
    await form
      .getByLabel('Votre message')
      .fill('Mon chauffe-eau fuit, pouvez-vous passer cette semaine ?');
    await form.getByRole('button', { name: 'Envoyer ma demande' }).click();
    await expect(page).toHaveURL(/\/merci$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Demande envoyée' })).toBeVisible();
  });

  await test.step('le prospect apparaît dans le tableau de bord', async () => {
    await page.goto('/');
    await nav(page, 'Prospects', '/prospects');
    await expect(page.getByRole('heading', { level: 1, name: 'Prospects' })).toBeVisible();
    await expect(
      page
        .getByRole('region', { name: 'Nouveau' })
        .getByRole('button', { name: new RegExp(prospect) }),
    ).toBeVisible();
  });

  await test.step('e-mail de notification dans Mailpit', async () => {
    const mail = await waitForMail(request, account.email, /^Nouvelle demande/);
    expect(mail.Subject).toContain(prospect);
    expect(mail.Subject).toContain('Chauffe-eau');
    const body = await request.get(`${MAILPIT_API}/message/${mail.ID}`);
    const { Text, HTML } = (await body.json()) as { Text: string; HTML: string };
    expect(`${Text}\n${HTML}`).toContain('06 12 34 56 78');
  });
});

// Bug : `@SkipThrottle()` ne saute que le throttler nommé « default », or le seul throttler
// configuré s'appelle « auth-ip » (apps/api/src/app/app.module.ts). GET /api/auth/me et
// /api/auth/config (apps/api/src/auth/auth.controller.ts:54 et :91) sont donc limités à
// AUTH_RATE_LIMIT_PER_MINUTE requêtes par minute et par IP, et AuthStore.reload
// (apps/dashboard/src/app/core/auth/auth-store.ts:82) traite le 429 comme une absence de
// session : une douzaine de rechargements en une minute (ou plusieurs utilisateurs derrière la
// même IP) renvoient vers /connexion. À réactiver une fois la route corrigée (par exemple
// `@SkipThrottle({ 'auth-ip': true })`).
test.fixme('GET /api/auth/me et /api/auth/config ne sont pas limités par IP', async ({ page }) => {
  // Session ouverte : sans elle, le guard d'authentification répond 401 avant le throttler.
  await signUp(page, newAccount());
  for (const path of ['/api/auth/me', '/api/auth/config']) {
    const statuses = new Set<number>();
    for (let call = 0; call <= AUTH_RATE_LIMIT_PER_MINUTE; call += 1) {
      statuses.add((await page.request.get(path)).status());
    }
    expect([...statuses], path).toEqual([200]);
  }
});
