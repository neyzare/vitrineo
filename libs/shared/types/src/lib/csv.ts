/**
 * CSV lisibles par Excel en français, partagés par l'API (export des prospects) et le worker
 * (export RGPD complet).
 */
import type { CustomerType, LeadChannel, LeadStatus, TrafficSource } from './enums';
import {
  CUSTOMER_TYPE_LABELS,
  LEAD_CHANNEL_LABELS,
  LEAD_STATUS_LABELS,
  TRAFFIC_SOURCE_LABELS,
} from './labels';

/** Prospect tel qu'exporté (colonnes lues en base). */
export interface CsvLead {
  receivedAt: Date;
  name: string;
  customerType: CustomerType;
  phone: string | null;
  email: string | null;
  city: string | null;
  postalCode: string | null;
  subject: string;
  message: string | null;
  isUrgent: boolean;
  channel: LeadChannel;
  trafficSource: TrafficSource | null;
  searchQuery: string | null;
  status: LeadStatus;
  amountCents: number | null;
  nextFollowUpAt: Date | null;
  lostReason: string | null;
  note: string | null;
}

const COLUMNS: readonly [string, (lead: CsvLead) => string][] = [
  ['Reçu le', (lead) => formatCsvDateTime(lead.receivedAt)],
  ['Nom', (lead) => lead.name],
  ['Type de client', (lead) => CUSTOMER_TYPE_LABELS[lead.customerType]],
  ['Téléphone', (lead) => lead.phone ?? ''],
  ['E-mail', (lead) => lead.email ?? ''],
  ['Ville', (lead) => lead.city ?? ''],
  ['Code postal', (lead) => lead.postalCode ?? ''],
  ['Demande', (lead) => lead.subject],
  ['Message', (lead) => lead.message ?? ''],
  ['Urgent', (lead) => (lead.isUrgent ? 'Oui' : 'Non')],
  ['Canal', (lead) => LEAD_CHANNEL_LABELS[lead.channel]],
  ['Source', (lead) => (lead.trafficSource ? TRAFFIC_SOURCE_LABELS[lead.trafficSource] : '')],
  ['Recherche Google', (lead) => lead.searchQuery ?? ''],
  ['Statut', (lead) => LEAD_STATUS_LABELS[lead.status]],
  [
    'Montant (€ TTC)',
    (lead) => (lead.amountCents === null ? '' : formatCsvEuros(lead.amountCents)),
  ],
  [
    'Prochaine relance',
    (lead) => (lead.nextFollowUpAt ? formatCsvDateTime(lead.nextFollowUpAt) : ''),
  ],
  ['Motif de perte', (lead) => lead.lostReason ?? ''],
  ['Note', (lead) => lead.note ?? ''],
];

/**
 * CSV lisible par Excel en français : BOM UTF-8 (accents), séparateur « ; », fins de ligne
 * CRLF, dates et montants à la française.
 */
export function leadsToCsv(leads: readonly CsvLead[]): string {
  return toCsv(
    COLUMNS.map(([header]) => header),
    leads.map((lead) => COLUMNS.map(([, value]) => value(lead))),
  );
}

/** CSV générique, mêmes règles : BOM UTF-8, « ; », CRLF, cellules échappées. */
export function toCsv(headers: readonly string[], rows: readonly (readonly string[])[]): string {
  const lines = [headers, ...rows].map((cells) => cells.map(csvCell).join(';'));
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

/**
 * Cellule échappée. Une valeur qui commence par = + - @ (ou une tabulation) serait exécutée
 * comme une formule par le tableur : elle est préfixée d'une apostrophe (injection CSV).
 * Les données viennent des visiteurs du site : on ne leur fait pas confiance.
 */
export function csvCell(value: string): string {
  const safe = /^\s*[=+\-@]|^[\t\r]/.test(value) ? `'${value}` : value;
  return /[;"\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** « 04/10/2026 13:05 », heure de Paris. */
export function formatCsvDateTime(date: Date): string {
  return date
    .toLocaleString('fr-FR', {
      timeZone: 'Europe/Paris',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
    .replace(',', '');
}

/** « 1450 », « 1450,50 » : sans séparateur de milliers, pour que le tableur lise un nombre. */
export function formatCsvEuros(cents: number): string {
  const euros = Math.trunc(cents / 100);
  const rest = cents % 100;
  return rest === 0 ? String(euros) : `${euros},${String(rest).padStart(2, '0')}`;
}
