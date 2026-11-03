import { bookedMail, cancelledForOwnerMail, whenLabels } from './appointment-emails';

const CONTEXT = {
  business: {
    name: 'Maison <Auguste>',
    phone: '02 00 00 00 00',
    email: 'contact@maison-auguste.fr',
    address: '1 place de l’Exemple, 33000 Bordeaux',
    color: '#0f172a',
  },
  customer: { name: 'Sophie', email: 'sophie@example.fr' },
  service: 'Coupe homme',
  day: 'mardi 14 octobre',
  time: '9h30',
  durationMinutes: 45,
};

describe('e-mails des rendez-vous', () => {
  it('confirme au nom de l’entreprise, avec le lien d’annulation, textes échappés', () => {
    const mail = bookedMail(
      CONTEXT,
      'sophie@example.fr',
      'https://maison.fr/rendez-vous/annuler/abc',
    );
    expect(mail.subject).toBe('Rendez-vous confirmé le mardi 14 octobre à 9h30');
    expect(mail.replyTo).toBe('contact@maison-auguste.fr');
    expect(mail.text).toContain('https://maison.fr/rendez-vous/annuler/abc');
    expect(mail.html).toContain('Maison &lt;Auguste&gt;');
    expect(mail.html).not.toContain('<Auguste>');
  });

  it('prévient le professionnel d’une annulation, avec le lien du dashboard', () => {
    const mail = cancelledForOwnerMail(CONTEXT, 'pro@example.fr', 'https://app.weboria.fr');
    expect(mail.text).toContain('Sophie a annulé son rendez-vous du mardi 14 octobre à 9h30');
    expect(mail.text).toContain('https://app.weboria.fr/rendez-vous');
  });

  it('donne le jour et l’heure de Paris', () => {
    expect(whenLabels(new Date('2026-10-14T07:30:00Z'))).toEqual({
      day: 'mercredi 14 octobre',
      time: '9h30',
    });
  });
});
