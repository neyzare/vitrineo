import type { TrafficSource } from '@vitrio/shared-types';
import type { OutgoingMail } from '../notifications/mailer.service';

/** Ce dont les e-mails de demande ont besoin. */
export interface LeadMailContext {
  to: string;
  appUrl: string;
  /** Domaine principal du site (« plomberie-martin.fr »). */
  siteDomain: string;
  lead: {
    id: string;
    name: string;
    phone: string | null;
    email: string | null;
    city: string | null;
    subject: string;
    message: string | null;
    isUrgent: boolean;
    trafficSource: TrafficSource | null;
    searchQuery: string | null;
    receivedAt: Date;
  };
}

const TIME_ZONE = 'Europe/Paris';

/**
 * E-mail « Nouvelle demande » (maquette EmailDemande) : qui, comment le joindre, son message,
 * deux boutons (appeler, voir la fiche) et l'origine de la visite. Tables et styles en ligne
 * pour les clients e-mail ; tout texte saisi par le visiteur est échappé.
 */
export function newLeadMail(context: LeadMailContext, now = new Date()): OutgoingMail {
  const { lead } = context;
  const subject = `${lead.isUrgent ? '[Urgent] ' : ''}Nouvelle demande : ${lead.name} (${lead.subject})`;
  return {
    to: context.to,
    subject,
    ...(lead.email ? { replyTo: lead.email } : {}),
    text: [
      `Nouvelle demande${lead.isUrgent ? ' URGENTE' : ''} sur ${context.siteDomain}`,
      '',
      `${lead.name}${contactLine(lead) ? `, ${contactLine(lead)}` : ''}`,
      `Reçue ${formatReceived(lead.receivedAt, now)}`,
      '',
      `Demande : ${lead.subject}`,
      ...(lead.message ? ['', lead.message] : []),
      '',
      `Voir la fiche : ${leadUrl(context)}`,
      ...(originSentence(lead) ? ['', originSentence(lead) ?? ''] : []),
      '',
      `Gérer mes notifications : ${context.appUrl}/parametres`,
    ].join('\n'),
    html: layout({
      badge: lead.isUrgent ? 'Urgent' : null,
      title: `Nouvelle demande de devis sur ${context.siteDomain}`,
      body: `${leadCard(context, now)}
        ${messageBlock(lead)}
        ${actions(context)}
        ${
          originSentence(lead)
            ? `<p style="margin:0;font-size:13px;line-height:1.55;color:#5b6472">${escapeHtml(originSentence(lead) ?? '')}</p>`
            : ''
        }`,
      appUrl: context.appUrl,
    }),
  };
}

/** Relance : la demande attend toujours une réponse après le délai choisi. */
export function followUpMail(
  context: LeadMailContext,
  delayMinutes: number,
  now = new Date(),
): OutgoingMail {
  const { lead } = context;
  const delay = formatDelay(delayMinutes);
  return {
    to: context.to,
    subject: `Rappel : ${lead.name} attend votre réponse depuis ${delay}`,
    text: [
      `${lead.name} attend votre réponse depuis ${delay}.`,
      'Plus vous rappelez vite, plus vous avez de chances de signer.',
      '',
      `${lead.name}${contactLine(lead) ? `, ${contactLine(lead)}` : ''}`,
      `Demande : ${lead.subject}`,
      '',
      `Voir la fiche : ${leadUrl(context)}`,
      '',
      `Gérer mes notifications : ${context.appUrl}/parametres`,
    ].join('\n'),
    html: layout({
      badge: lead.isUrgent ? 'Urgent' : null,
      title: `${lead.name} attend votre réponse depuis ${delay}`,
      body: `<p style="margin:0;font-size:15px;line-height:1.55;color:#334155">Plus vous rappelez vite, plus vous avez de chances de signer.</p>
        ${leadCard(context, now)}
        ${actions(context)}`,
      appUrl: context.appUrl,
    }),
  };
}

/** SMS d'une demande urgente (court : un seul SMS de 160 caractères si possible). */
export function urgentLeadSms(context: LeadMailContext): string {
  const { lead } = context;
  const phone = lead.phone ? ` (${lead.phone})` : '';
  const subject = lead.subject.length > 50 ? `${lead.subject.slice(0, 49)}…` : lead.subject;
  return `Vitrio : demande urgente de ${lead.name}${phone} : ${subject}. ${leadUrl(context)}`;
}

function layout(options: {
  badge: string | null;
  title: string;
  body: string;
  appUrl: string;
}): string {
  return `<!doctype html>
<html lang="fr">
  <body style="margin:0;padding:32px 12px;background:#f5f6f2;font-family:Figtree,Arial,sans-serif;color:#0f172a">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e4e6e1;border-radius:16px">
      <tr><td style="padding:22px 32px;border-bottom:1px solid #eef0ec">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
          <td style="font-size:16px;font-weight:700"><span style="display:inline-block;width:26px;height:26px;line-height:26px;border-radius:7px;background:#0e7c66;color:#ffffff;text-align:center;font-weight:800;margin-right:10px">V</span>Vitrio</td>
          ${
            options.badge
              ? `<td align="right"><span style="display:inline-block;padding:3px 9px;border-radius:999px;background:#fee2e2;color:#b91c1c;font-size:12px;font-weight:600">${escapeHtml(options.badge)}</span></td>`
              : ''
          }
        </tr></table>
      </td></tr>
      <tr><td style="padding:32px">
        <h1 style="margin:0 0 22px;font-size:28px;line-height:1.15;font-weight:800">${escapeHtml(options.title)}</h1>
        ${options.body}
      </td></tr>
    </table>
    <p style="margin:18px 0 0;text-align:center;font-size:12px;line-height:1.6;color:#66707c">Vous recevez cet e-mail car vous êtes client Vitrio.<br><a href="${escapeHtml(`${options.appUrl}/parametres`)}" style="color:#66707c">Gérer mes notifications</a></p>
  </body>
</html>`;
}

function leadCard(context: LeadMailContext, now: Date): string {
  const { lead } = context;
  const contact = contactLine(lead);
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f6f2;border-radius:14px;margin:0 0 22px"><tr>
    <td width="64" style="padding:16px 0 16px 16px"><span style="display:inline-block;width:48px;height:48px;line-height:48px;border-radius:24px;background:#7c3aed;color:#ffffff;text-align:center;font-size:18px;font-weight:700">${escapeHtml(initials(lead.name))}</span></td>
    <td style="padding:16px 14px"><div style="font-size:17px;font-weight:600">${escapeHtml(lead.name)}</div>${
      contact
        ? `<div style="font-size:14px;color:#5b6472;margin-top:3px">${escapeHtml(contact)}</div>`
        : ''
    }</td>
    <td align="right" style="padding:16px;font-size:13px;color:#66707c;white-space:nowrap">${escapeHtml(formatReceived(lead.receivedAt, now))}</td>
  </tr></table>`;
}

function messageBlock(lead: LeadMailContext['lead']): string {
  const text = lead.message || lead.subject;
  return `<p style="margin:0 0 8px;font-size:13px;font-weight:600;color:#5b6472">Son message</p>
    <p style="margin:0 0 22px;font-size:16px;line-height:1.6;color:#334155;white-space:pre-line">« ${escapeHtml(text)} »</p>`;
}

function actions(context: LeadMailContext): string {
  const { lead } = context;
  const tel = lead.phone ? `tel:${lead.phone.replace(/[^\d+]/g, '')}` : null;
  const firstName = lead.name.split(/\s+/)[0] ?? lead.name;
  const button = (href: string, label: string, primary: boolean) =>
    `<a href="${escapeHtml(href)}" style="display:block;text-align:center;padding:14px 12px;border-radius:10px;font-size:15px;font-weight:600;text-decoration:none;${
      primary
        ? 'background:#0e7c66;color:#ffffff'
        : 'background:#ffffff;color:#0f172a;border:1px solid #d9dcd6'
    }">${escapeHtml(label)}</a>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 22px"><tr>
    ${tel ? `<td width="50%" style="padding-right:5px">${button(tel, `Appeler ${firstName}`, true)}</td>` : ''}
    <td ${tel ? 'width="50%" style="padding-left:5px"' : ''}>${button(leadUrl(context), 'Voir la fiche', !tel)}</td>
  </tr></table>`;
}

function leadUrl(context: LeadMailContext): string {
  return `${context.appUrl}/prospects/${context.lead.id}`;
}

function contactLine(lead: LeadMailContext['lead']): string {
  return [lead.phone, lead.city].filter(Boolean).join(', ');
}

/** « Cette personne a trouvé votre site en cherchant « … » sur Google. » */
function originSentence(lead: LeadMailContext['lead']): string | null {
  switch (lead.trafficSource) {
    case 'GOOGLE_SEARCH':
      return lead.searchQuery
        ? `Cette personne a trouvé votre site en cherchant « ${lead.searchQuery} » sur Google.`
        : 'Cette personne a trouvé votre site grâce à une recherche Google.';
    case 'GOOGLE_MAPS':
      return 'Cette personne a trouvé votre site depuis Google Maps.';
    case 'SOCIAL':
      return 'Cette personne a trouvé votre site depuis Facebook ou Instagram.';
    default:
      return null;
  }
}

/** « Aujourd’hui, 18:42 », « Hier, 18:42 », sinon « 24/09, 18:42 ». */
export function formatReceived(date: Date, now = new Date()): string {
  const day = (d: Date) => d.toLocaleDateString('sv-SE', { timeZone: TIME_ZONE });
  const time = date.toLocaleTimeString('fr-FR', {
    timeZone: TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
  });
  const days = Math.round((Date.parse(day(now)) - Date.parse(day(date))) / 86_400_000);
  if (days === 0) return `Aujourd’hui, ${time}`;
  if (days === 1) return `Hier, ${time}`;
  return `${date.toLocaleDateString('fr-FR', { timeZone: TIME_ZONE, day: '2-digit', month: '2-digit' })}, ${time}`;
}

/** « 2 heures », « 30 minutes », « 1 jour ». */
export function formatDelay(minutes: number): string {
  if (minutes < 60) return `${minutes} minute${minutes > 1 ? 's' : ''}`;
  if (minutes < 1440) {
    const hours = Math.round(minutes / 60);
    return `${hours} heure${hours > 1 ? 's' : ''}`;
  }
  const days = Math.round(minutes / 1440);
  return `${days} jour${days > 1 ? 's' : ''}`;
}

function initials(name: string): string {
  const words = name
    .trim()
    .split(/[\s-]+/)
    .filter(Boolean);
  const letters =
    words.length > 1
      ? `${words[0]?.charAt(0) ?? ''}${words[words.length - 1]?.charAt(0) ?? ''}`
      : (words[0] ?? '').slice(0, 2);
  return letters.toLocaleUpperCase('fr-FR');
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
