/** Libellés affichés (français) des énumérations, partagés par le dashboard et les e-mails. */
import type { CustomerType, DeviceType, LeadChannel, LeadStatus, TrafficSource } from './enums';
import type { LeadEventPayload } from './models';
import type { PlanId } from './plans';

export const LEAD_STATUS_LABELS: Readonly<Record<LeadStatus, string>> = {
  NEW: 'Nouveau',
  TO_CALL: 'À rappeler',
  QUOTE_SENT: 'Devis envoyé',
  WON: 'Gagné',
  LOST: 'Perdu',
};

export const CUSTOMER_TYPE_LABELS: Readonly<Record<CustomerType, string>> = {
  INDIVIDUAL: 'Particulier',
  BUSINESS: 'Professionnel',
};

export const TRAFFIC_SOURCE_LABELS: Readonly<Record<TrafficSource, string>> = {
  GOOGLE_SEARCH: 'Recherche Google',
  GOOGLE_MAPS: 'Google Maps',
  DIRECT: 'Accès direct',
  SOCIAL: 'Facebook et Instagram',
  OTHER: 'Autres',
};

/** « de septembre », « d’août », « d’octobre » (élision devant une voyelle). */
export function ofMonth(month: string): string {
  return /^[aeiouyéè]/i.test(month) ? `d’${month}` : `de ${month}`;
}

export const DEVICE_TYPE_LABELS: Readonly<Record<DeviceType, string>> = {
  MOBILE: 'Téléphone',
  DESKTOP: 'Ordinateur',
  TABLET: 'Tablette',
};

export const LEAD_CHANNEL_LABELS: Readonly<Record<LeadChannel, string>> = {
  QUOTE_FORM: 'Formulaire devis',
  CONTACT_FORM: 'Formulaire contact',
  APPOINTMENT: 'Rendez-vous en ligne',
  PHONE_CALL: 'Appel',
  MISSED_CALL: 'Appel manqué',
  MANUAL: 'Ajout manuel',
};

export const PLAN_LABELS: Readonly<Record<PlanId, string>> = {
  essentiel: 'Essentiel',
  pro: 'Pro',
  premium: 'Premium',
};

/**
 * Origine d'un prospect telle qu'affichée dans les listes : Google Maps quand la demande en
 * vient (information la plus parlante pour un artisan), sinon le canal de la demande.
 */
export function leadSourceLabel(channel: LeadChannel, trafficSource: TrafficSource | null): string {
  return trafficSource === 'GOOGLE_MAPS'
    ? TRAFFIC_SOURCE_LABELS.GOOGLE_MAPS
    : LEAD_CHANNEL_LABELS[channel];
}

const RECEIVED_LABELS: Readonly<Record<LeadChannel, string>> = {
  QUOTE_FORM: 'Demande reçue via le formulaire de devis',
  CONTACT_FORM: 'Demande reçue via le formulaire de contact',
  APPOINTMENT: 'Rendez-vous réservé en ligne',
  PHONE_CALL: 'Appel reçu depuis le site',
  MISSED_CALL: 'Appel manqué depuis le site',
  MANUAL: 'Prospect ajouté à la main',
};

/** « de 6 minutes », « de moins d'une minute » ; vide si la durée est inconnue. */
function callDuration(durationSec: number | undefined): string {
  if (durationSec === undefined) return '';
  const minutes = Math.round(durationSec / 60);
  if (minutes < 1) return ' de moins d’une minute';
  return minutes === 1 ? ' d’une minute' : ` de ${minutes} minutes`;
}

/**
 * Ligne d'historique d'un prospect (« Appel sortant de 6 minutes », « Devis consulté »).
 * `channel` : canal d'arrivée du prospect, qui précise la ligne « Demande reçue ».
 */
export function leadEventLabel(event: LeadEventPayload, channel: LeadChannel): string {
  switch (event.type) {
    case 'LEAD_RECEIVED':
      return RECEIVED_LABELS[channel];
    case 'CALL_OUTBOUND':
      return event.data?.via === 'dashboard'
        ? 'Appel lancé depuis Weboria'
        : `Appel sortant${callDuration(event.data?.durationSec)}`;
    case 'CALL_INBOUND':
      return `Appel reçu${callDuration(event.data?.durationSec)}`;
    case 'EMAIL_SENT':
      return event.data?.via === 'dashboard' ? 'E-mail écrit depuis Weboria' : 'E-mail envoyé';
    case 'SMS_SENT':
      return event.data?.via === 'dashboard' ? 'SMS écrit depuis Weboria' : 'SMS envoyé';
    case 'QUOTE_SENT':
      return 'Devis envoyé par e-mail';
    case 'QUOTE_VIEWED':
      return 'Devis consulté par le client';
    case 'STATUS_CHANGED':
      return event.data
        ? `Statut changé : ${LEAD_STATUS_LABELS[event.data.from]} → ${LEAD_STATUS_LABELS[event.data.to]}`
        : 'Statut changé';
    case 'NOTE':
      return event.data?.text ? `Note : ${event.data.text}` : 'Note ajoutée';
  }
}
