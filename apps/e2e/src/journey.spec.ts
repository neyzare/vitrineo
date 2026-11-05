import { expect, test } from '@playwright/test';
import { MAILPIT_API, nav, newAccount, onboard, signUp, verifyEmail, waitForMail } from './support';

test('inscription, mise en ligne, demande de devis, prospect et e-mail', async ({
  page,
  request,
}) => {
  const account = newAccount();
  const prospect = `Marie Prospect ${Date.now().toString(36)}`;

  await test.step('inscription et assistant en 6 étapes', async () => {
    await signUp(page, account);
    await verifyEmail(request, account.email);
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
