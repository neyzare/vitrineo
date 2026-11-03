import { escapeHtml, layout } from '../leads/lead-emails';
import type { OutgoingMail } from '../notifications/mailer.service';

export interface BillingMailContext {
  to: string;
  appUrl: string;
  siteName: string;
}

/** Bouton principal d'un e-mail (repris par les e-mails RGPD et d'invitation). */
export const button = (href: string, label: string) =>
  `<a href="${escapeHtml(href)}" style="display:inline-block;padding:13px 22px;border-radius:10px;background:#0e7c66;color:#ffffff;font-size:15px;font-weight:600;text-decoration:none">${escapeHtml(label)}</a>`;

export const paragraph = (text: string) =>
  `<p style="margin:0 0 22px;font-size:15px;line-height:1.55;color:#334155">${escapeHtml(text)}</p>`;

const dateFormat = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  timeZone: 'Europe/Paris',
});

/** Paiement refusé : la carte est à mettre à jour avant la fin des relances. */
export function paymentFailedMail(context: BillingMailContext, graceUntil: Date): OutgoingMail {
  const until = dateFormat.format(graceUntil);
  const link = `${context.appUrl}/abonnement`;
  const text = `Le prélèvement de votre abonnement Weboria pour ${context.siteName} n’a pas pu être effectué. Mettez à jour votre moyen de paiement avant le ${until} pour que votre site reste en ligne.`;
  return {
    to: context.to,
    subject: 'Paiement refusé : mettez à jour votre carte',
    text: [text, '', `Mettre à jour mon moyen de paiement : ${link}`].join('\n'),
    html: layout({
      badge: 'Paiement refusé',
      title: 'Votre paiement n’a pas abouti',
      body: `${paragraph(text)}${paragraph('Nous réessaierons automatiquement dans les prochains jours. Aucune action n’est nécessaire si votre banque a simplement refusé un prélèvement ponctuel.')}${button(link, 'Mettre à jour ma carte')}`,
      appUrl: context.appUrl,
    }),
  };
}

/** Site mis en pause : fin de l'abonnement (impayé après relances, ou résiliation). */
export function sitePausedMail(context: BillingMailContext, unpaid: boolean): OutgoingMail {
  const link = `${context.appUrl}/abonnement`;
  const text = unpaid
    ? `Faute de paiement, votre site ${context.siteName} est en pause : ses visiteurs voient une page d’indisponibilité. Il revient en ligne dès que votre abonnement est réglé.`
    : `Votre abonnement a pris fin : votre site ${context.siteName} est en pause. Ses visiteurs voient une page d’indisponibilité. Vos données restent disponibles, et vous pouvez le remettre en ligne à tout moment.`;
  return {
    to: context.to,
    subject: `Votre site ${context.siteName} est en pause`,
    text: [text, '', `Réactiver mon site : ${link}`].join('\n'),
    html: layout({
      badge: 'Site en pause',
      title: 'Votre site est en pause',
      body: `${paragraph(text)}${button(link, unpaid ? 'Régler mon abonnement' : 'Réactiver mon site')}`,
      appUrl: context.appUrl,
    }),
  };
}
