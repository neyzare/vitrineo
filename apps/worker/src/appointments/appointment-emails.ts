import { escapeHtml, layout } from '../leads/lead-emails';
import { button, paragraph } from '../billing/billing-emails';
import type { OutgoingMail } from '../notifications/mailer.service';

/** Rendez-vous tel que présenté au client et au professionnel. */
export interface AppointmentMailContext {
  business: {
    name: string;
    phone: string;
    email?: string;
    /** Adresse du rendez-vous (établissement) ; absente pour un métier qui se déplace. */
    address: string | null;
    /** Couleur du site, pour les e-mails au client (envoyés au nom de l'entreprise). */
    color: string;
  };
  customer: { name: string; email: string | null };
  service: string;
  /** « mardi 14 octobre », « 9h30 ». */
  day: string;
  time: string;
  durationMinutes: number;
}

const dateFormat = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'Europe/Paris',
});
const timeFormat = new Intl.DateTimeFormat('fr-FR', {
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'Europe/Paris',
});

/** « mardi 14 octobre » et « 9h30 » pour un instant (heure de Paris). */
export function whenLabels(instant: Date): { day: string; time: string } {
  return { day: dateFormat.format(instant), time: timeFormat.format(instant).replace(':', 'h') };
}

/**
 * Mise en page des e-mails au client : au nom de l'entreprise (son nom, sa couleur), Weboria
 * n'apparaît qu'en mention discrète.
 */
function customerLayout(context: AppointmentMailContext, title: string, body: string): string {
  const color = /^#[0-9a-f]{6}$/i.test(context.business.color) ? context.business.color : '#0e7c66';
  return `<!doctype html>
<html lang="fr">
  <head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
  <body style="margin:0;padding:32px 12px;background:#f5f6f2;font-family:system-ui,-apple-system,'Segoe UI',Arial,sans-serif;color:#0f172a">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e4e6e1;border-radius:16px">
      <tr><td style="padding:22px 32px;background:${color};border-radius:15px 15px 0 0;color:#ffffff;font-size:17px;font-weight:700">${escapeHtml(context.business.name)}</td></tr>
      <tr><td style="padding:28px 32px">
        <h1 style="margin:0 0 18px;font-size:24px;line-height:1.25">${escapeHtml(title)}</h1>
        ${body}
      </td></tr>
      <tr><td style="padding:16px 32px 24px;border-top:1px solid #eef0ec;font-size:12px;line-height:1.5;color:#66707c">
        ${escapeHtml(context.business.name)}, ${escapeHtml(context.business.phone)}. Réservation en ligne propulsée par Weboria.
      </td></tr>
    </table>
  </body>
</html>`;
}

/** Récapitulatif du rendez-vous (prestation, date, durée, lieu). */
function summary(context: AppointmentMailContext): { html: string; text: string[] } {
  const rows: [string, string][] = [
    ['Prestation', context.service],
    ['Date', `${context.day} à ${context.time}`],
    ['Durée', `${context.durationMinutes} minutes`],
    ...(context.business.address
      ? ([['Adresse', context.business.address]] as [string, string][])
      : []),
    ['Téléphone', context.business.phone],
  ];
  return {
    html: `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin:0 0 24px;border:1px solid #eef0ec;border-radius:12px">${rows
      .map(
        ([label, value]) =>
          `<tr><td style="padding:10px 14px;font-size:13px;color:#5b6472;width:110px">${escapeHtml(label)}</td><td style="padding:10px 14px;font-size:15px;font-weight:600">${escapeHtml(value)}</td></tr>`,
      )
      .join('')}</table>`,
    text: rows.map(([label, value]) => `${label} : ${value}`),
  };
}

/** Confirmation au client, avec le lien d'annulation. */
export function bookedMail(
  context: AppointmentMailContext,
  to: string,
  cancelUrl: string,
): OutgoingMail {
  const intro = `Bonjour ${context.customer.name}, votre rendez-vous chez ${context.business.name} est confirmé.`;
  const details = summary(context);
  const cancel = 'Un empêchement ? Vous pouvez annuler en un clic, pour libérer le créneau.';
  return {
    to,
    subject: `Rendez-vous confirmé le ${context.day} à ${context.time}`,
    replyTo: context.business.email,
    text: [intro, '', ...details.text, '', cancel, cancelUrl].join('\n'),
    html: customerLayout(
      context,
      'Votre rendez-vous est confirmé',
      `${paragraph(intro)}${details.html}${paragraph(cancel)}${button(cancelUrl, 'Annuler le rendez-vous')}`,
    ),
  };
}

/** Rappel au client, la veille. */
export function reminderMail(
  context: AppointmentMailContext,
  to: string,
  cancelUrl: string,
): OutgoingMail {
  const intro = `Bonjour ${context.customer.name}, nous vous rappelons votre rendez-vous chez ${context.business.name}, le ${context.day} à ${context.time}.`;
  const details = summary(context);
  const cancel = 'Si vous ne pouvez plus venir, merci d’annuler pour libérer le créneau.';
  return {
    to,
    subject: `Rappel : votre rendez-vous le ${context.day} à ${context.time}`,
    replyTo: context.business.email,
    text: [intro, '', ...details.text, '', cancel, cancelUrl].join('\n'),
    html: customerLayout(
      context,
      'Rappel de votre rendez-vous',
      `${paragraph(intro)}${details.html}${paragraph(cancel)}${button(cancelUrl, 'Annuler le rendez-vous')}`,
    ),
  };
}

/** Annulation par le professionnel : le client est prévenu et invité à reprendre un créneau. */
export function cancelledForCustomerMail(
  context: AppointmentMailContext,
  to: string,
  bookingUrl: string,
): OutgoingMail {
  const intro = `Bonjour ${context.customer.name}, ${context.business.name} a dû annuler votre rendez-vous du ${context.day} à ${context.time} (${context.service}). Toutes nos excuses pour ce contretemps.`;
  const next = `Vous pouvez choisir un autre créneau en ligne, ou nous appeler au ${context.business.phone}.`;
  return {
    to,
    subject: `Rendez-vous du ${context.day} annulé`,
    replyTo: context.business.email,
    text: [intro, '', next, bookingUrl].join('\n'),
    html: customerLayout(
      context,
      'Votre rendez-vous est annulé',
      `${paragraph(intro)}${paragraph(next)}${button(bookingUrl, 'Choisir un autre créneau')}`,
    ),
  };
}

/** Annulation par le client : le professionnel est prévenu (créneau de nouveau libre). */
export function cancelledForOwnerMail(
  context: AppointmentMailContext,
  to: string,
  appUrl: string,
): OutgoingMail {
  const text = `${context.customer.name} a annulé son rendez-vous du ${context.day} à ${context.time} (${context.service}). Le créneau est de nouveau proposé sur votre site.`;
  const link = `${appUrl}/rendez-vous`;
  return {
    to,
    subject: `Rendez-vous annulé : ${context.customer.name}, ${context.day} à ${context.time}`,
    text: [text, '', `Voir mes rendez-vous : ${link}`].join('\n'),
    html: layout({
      badge: 'Annulation',
      title: 'Un rendez-vous a été annulé',
      body: `${paragraph(text)}${button(link, 'Voir mes rendez-vous')}`,
      appUrl,
    }),
  };
}
