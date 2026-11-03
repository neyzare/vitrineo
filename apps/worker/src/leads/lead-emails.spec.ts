import {
  followUpMail,
  formatDelay,
  formatReceived,
  type LeadMailContext,
  newLeadMail,
  toGsm,
  urgentLeadSms,
} from './lead-emails';

const context: LeadMailContext = {
  to: 'julien@plomberie-martin.fr',
  appUrl: 'http://localhost:4200',
  siteDomain: 'plomberie-martin.fr',
  lead: {
    id: 'lead-1',
    name: 'Sophie Lambert',
    phone: '06 45 78 12 90',
    email: 'sophie@example.fr',
    city: 'Orléans',
    subject: 'Fuite sous l’évier',
    message: 'Bonjour, <script>alert(1)</script> fuite !',
    isUrgent: true,
    trafficSource: 'GOOGLE_SEARCH',
    searchQuery: null,
    receivedAt: new Date('2026-09-26T16:42:00Z'),
  },
};

describe('newLeadMail', () => {
  const mail = newLeadMail(context, new Date('2026-09-27T08:00:00Z'));

  it('reprend la maquette : urgence, contact, message, boutons', () => {
    expect(mail.subject).toBe('[Urgent] Nouvelle demande : Sophie Lambert (Fuite sous l’évier)');
    expect(mail.replyTo).toBe('sophie@example.fr');
    expect(mail.html).toContain('Nouvelle demande de devis sur plomberie-martin.fr');
    expect(mail.html).toContain('white-space:nowrap">06 45 78 12 90</span>, Orléans');
    expect(mail.html).toContain('Hier, 18:42');
    expect(mail.html).toContain('href="tel:0645781290"');
    expect(mail.html).toContain('Appeler Sophie');
    expect(mail.html).toContain('href="http://localhost:4200/prospects/lead-1"');
    expect(mail.html).toContain('grâce à une recherche Google');
    expect(mail.text).toContain('Voir la fiche : http://localhost:4200/prospects/lead-1');
  });

  it('échappe le texte saisi par le visiteur', () => {
    expect(mail.html).not.toContain('<script>');
    expect(mail.html).toContain('&lt;script&gt;');
  });
});

describe('followUpMail et SMS', () => {
  it('annonce le délai écoulé', () => {
    const mail = followUpMail(context, 120);
    expect(mail.subject).toBe('Rappel : Sophie Lambert attend votre réponse depuis 2 heures');
  });

  it('résume la demande urgente en un SMS', () => {
    const sms = urgentLeadSms(context);
    expect(sms).toBe(
      "Weboria : demande urgente de Sophie Lambert (06 45 78 12 90) : Fuite sous l'évier. http://localhost:4200/prospects/lead-1",
    );
  });

  it('ramène le SMS à l’alphabet GSM et tronque un nom trop long', () => {
    expect(toGsm('L’évier « cassé »… Józef')).toBe('L\'évier " cassé "... Jozef');
    const long = urgentLeadSms({ ...context, lead: { ...context.lead, name: 'A'.repeat(120) } });
    expect(long).toContain(`${'A'.repeat(27)}...`);
  });

  it('formate dates et délais', () => {
    const now = new Date('2026-09-26T20:00:00Z');
    expect(formatReceived(new Date('2026-09-26T16:42:00Z'), now)).toBe('Aujourd’hui, 18:42');
    expect(formatDelay(30)).toBe('30 minutes');
    expect(formatDelay(60)).toBe('1 heure');
    expect(formatDelay(1440)).toBe('1 jour');
  });
});
