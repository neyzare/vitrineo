import { DATA_EXPORT_TTL_DAYS } from '@weboria/server-queues';
import { INVITATION_TTL_DAYS, SITE_ROLE_LABELS, type SiteMemberRole } from '@weboria/shared-types';
import { button, paragraph } from '../billing/billing-emails';
import { layout } from '../leads/lead-emails';
import type { OutgoingMail } from '../notifications/mailer.service';

const dateFormat = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  timeZone: 'Europe/Paris',
});

export interface InvitationMailContext {
  to: string;
  appUrl: string;
  siteName: string;
  role: SiteMemberRole;
  invitedBy: string | null;
  /** Lien d'acceptation, jeton compris. */
  link: string;
}

/** Invitation d'un collaborateur sur un site (onglet Accès). */
export function invitationMail(context: InvitationMailContext): OutgoingMail {
  const who = context.invitedBy ?? 'Le propriétaire du site';
  const role = SITE_ROLE_LABELS[context.role].toLowerCase();
  const text = `${who} vous invite à rejoindre l’espace Weboria de ${context.siteName}, en tant que ${role}.`;
  const validity = `Ce lien est valable ${INVITATION_TTL_DAYS} jours. Si vous ne vous attendiez pas à cette invitation, ignorez cet e-mail.`;
  return {
    to: context.to,
    subject: `Invitation à rejoindre ${context.siteName} sur Weboria`,
    text: [text, '', `Accepter l’invitation : ${context.link}`, '', validity].join('\n'),
    html: layout({
      badge: 'Invitation',
      title: `Rejoignez ${context.siteName}`,
      body: `${paragraph(text)}${paragraph(validity)}${button(context.link, 'Accepter l’invitation')}`,
      appUrl: context.appUrl,
    }),
  };
}

export interface ExportMailContext {
  to: string;
  appUrl: string;
  siteName: string;
  expiresAt: Date;
}

/**
 * Export prêt. Le lien mène à l'écran Paramètres, d'où le téléchargement exige une session de
 * propriétaire : un e-mail transféré ne donne pas accès aux données.
 */
export function dataExportReadyMail(context: ExportMailContext): OutgoingMail {
  const link = `${context.appUrl}/parametres/donnees`;
  const text = `L’export des données de ${context.siteName} est prêt : prospects, statistiques, contenus du site et factures, en CSV et JSON.`;
  const until = `Vous pouvez le télécharger depuis vos paramètres jusqu’au ${dateFormat.format(context.expiresAt)} (${DATA_EXPORT_TTL_DAYS} jours). Il sera ensuite effacé.`;
  return {
    to: context.to,
    subject: 'Votre export de données est prêt',
    text: [text, until, '', `Télécharger mes données : ${link}`].join('\n'),
    html: layout({
      badge: 'Données',
      title: 'Votre export est prêt',
      body: `${paragraph(text)}${paragraph(until)}${button(link, 'Télécharger mes données')}`,
      appUrl: context.appUrl,
    }),
  };
}

/** Export impossible : rien à télécharger, on propose de recommencer. */
export function dataExportFailedMail(context: Omit<ExportMailContext, 'expiresAt'>): OutgoingMail {
  const link = `${context.appUrl}/parametres/donnees`;
  const text = `L’export des données de ${context.siteName} n’a pas pu être préparé. Vous pouvez relancer l’export depuis vos paramètres ; si le problème persiste, répondez à cet e-mail.`;
  return {
    to: context.to,
    subject: 'Votre export de données n’a pas abouti',
    text: [text, '', `Relancer l’export : ${link}`].join('\n'),
    html: layout({
      badge: 'Données',
      title: 'L’export n’a pas abouti',
      body: `${paragraph(text)}${button(link, 'Relancer l’export')}`,
      appUrl: context.appUrl,
    }),
  };
}

/** Confirmation de suppression, envoyée une fois les données effacées. */
export function accountDeletedMail(context: {
  to: string;
  appUrl: string;
  siteName: string;
}): OutgoingMail {
  const text = `Comme vous l’avez demandé, le site ${context.siteName} et ses données (prospects, statistiques, contenus, photos) ont été supprimés de Weboria. Votre abonnement est résilié.`;
  const invoices =
    'Vos factures restent disponibles auprès de notre prestataire de paiement, comme la loi l’impose pour la comptabilité.';
  return {
    to: context.to,
    subject: `Votre site ${context.siteName} a été supprimé`,
    text: [text, '', invoices, '', 'Merci d’avoir utilisé Weboria.'].join('\n'),
    html: layout({
      badge: 'Compte supprimé',
      title: 'Vos données ont été supprimées',
      body: `${paragraph(text)}${paragraph(invoices)}${paragraph('Merci d’avoir utilisé Weboria.')}`,
      appUrl: context.appUrl,
    }),
  };
}
