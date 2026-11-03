import type { LeadChannel, LeadStatus, TrafficSource } from '@weboria/shared-types';

/** Onglets de statut (maquettes Prospects) : libellés au pluriel. */
export const STATUS_TABS: readonly { status: LeadStatus | null; label: string; short: string }[] = [
  { status: null, label: 'Tous', short: 'Tous' },
  { status: 'NEW', label: 'Nouveaux', short: 'Nouveaux' },
  { status: 'TO_CALL', label: 'À rappeler', short: 'À rappeler' },
  { status: 'QUOTE_SENT', label: 'Devis envoyés', short: 'Devis' },
  { status: 'WON', label: 'Gagnés', short: 'Gagnés' },
  { status: 'LOST', label: 'Perdus', short: 'Perdus' },
];

const SHORT_CHANNELS: Readonly<Record<LeadChannel, string>> = {
  QUOTE_FORM: 'Devis',
  CONTACT_FORM: 'Contact',
  APPOINTMENT: 'Rendez-vous',
  PHONE_CALL: 'Appel',
  MISSED_CALL: 'Appel manqué',
  MANUAL: 'Ajout manuel',
};

/** Source courte d'une carte du kanban : « Google Maps », sinon le canal (« Devis », « Appel »). */
export function leadShortSource(channel: LeadChannel, trafficSource: TrafficSource | null): string {
  return trafficSource === 'GOOGLE_MAPS' ? 'Google Maps' : SHORT_CHANNELS[channel];
}
