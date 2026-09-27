/** Libellés affichés (français) des énumérations, partagés par le dashboard et les e-mails. */
import type { LeadChannel, TrafficSource } from './enums';
import type { PlanId } from './plans';

export const TRAFFIC_SOURCE_LABELS: Readonly<Record<TrafficSource, string>> = {
  GOOGLE_SEARCH: 'Recherche Google',
  GOOGLE_MAPS: 'Google Maps',
  DIRECT: 'Accès direct',
  SOCIAL: 'Facebook et Instagram',
  OTHER: 'Autres',
};

export const LEAD_CHANNEL_LABELS: Readonly<Record<LeadChannel, string>> = {
  QUOTE_FORM: 'Formulaire devis',
  CONTACT_FORM: 'Formulaire contact',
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
