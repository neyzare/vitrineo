import { weeklyDigestMail } from '../digest/weekly-digest-email';
import { accountDeletedMail, dataExportReadyMail, invitationMail } from './privacy-emails';
import { retentionCutoff } from './privacy-maintenance.service';

describe('retentionCutoff', () => {
  it('recule du nombre de mois, jour compris', () => {
    expect(retentionCutoff(new Date('2026-10-04T03:30:00Z'), 6).toISOString()).toBe(
      '2026-04-04T03:30:00.000Z',
    );
    expect(retentionCutoff(new Date('2026-10-04T03:30:00Z'), 36).toISOString()).toBe(
      '2023-10-04T03:30:00.000Z',
    );
  });

  it('ramène une fin de mois au dernier jour du mois visé', () => {
    expect(retentionCutoff(new Date('2026-08-31T00:00:00Z'), 6).toISOString()).toBe(
      '2026-02-28T00:00:00.000Z',
    );
  });
});

describe('e-mails RGPD et d’accès', () => {
  it('échappe le nom du site et de l’invitant dans l’invitation', () => {
    const mail = invitationMail({
      to: 'lea@example.test',
      appUrl: 'https://app.weboria.test',
      siteName: 'Plomberie <Martin>',
      role: 'EDITOR',
      invitedBy: 'Julien "J" Martin',
      link: 'https://app.weboria.test/invitation?jeton=abc',
    });
    expect(mail.subject).toBe('Invitation à rejoindre Plomberie <Martin> sur Weboria');
    expect(mail.html).toContain('Plomberie &lt;Martin&gt;');
    expect(mail.html).not.toContain('<Martin>');
    expect(mail.text).toContain('en tant que collaborateur');
    expect(mail.text).toContain('https://app.weboria.test/invitation?jeton=abc');
  });

  it('renvoie vers les paramètres pour télécharger l’export, avec sa date d’effacement', () => {
    const mail = dataExportReadyMail({
      to: 'julien@example.test',
      appUrl: 'https://app.weboria.test',
      siteName: 'Plomberie Martin',
      expiresAt: new Date('2026-10-11T10:00:00Z'),
    });
    expect(mail.text).toContain('jusqu’au 11 octobre');
    expect(mail.text).toContain('https://app.weboria.test/parametres/donnees');
  });

  it('confirme la suppression et rappelle la conservation des factures', () => {
    const mail = accountDeletedMail({
      to: 'julien@example.test',
      appUrl: 'https://app.weboria.test',
      siteName: 'Plomberie Martin',
    });
    expect(mail.subject).toBe('Votre site Plomberie Martin a été supprimé');
    expect(mail.text).toContain('factures');
  });

  it('résume la semaine en quatre chiffres, avec l’évolution', () => {
    const mail = weeklyDigestMail({
      to: 'julien@example.test',
      appUrl: 'https://app.weboria.test',
      firstName: 'Julien',
      siteName: 'Plomberie Martin',
      periodLabel: 'du 28 septembre au 4 octobre',
      week: { leads: 3, callClicks: 5, visits: 120 },
      previous: { leads: 2, callClicks: 5, visits: 100 },
      pendingLeads: 1,
    });
    expect(mail.subject).toBe('Votre semaine : 3 demandes, 120 visites');
    expect(mail.text).toContain('- Visites : 120 (+20 %)');
    expect(mail.text).toContain('Traiter mes demandes : https://app.weboria.test/prospects');
  });
});
