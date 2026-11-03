import type { LeadEventView, LeadListItem, LeadStatus } from '@weboria/shared-types';
import type { Tone } from '@weboria/ui';
import { formatInteger } from '../core/format';

const TIME_ZONE = 'Europe/Paris';

/** « 1 450 € », « 1 450,50 € ». */
export function formatAmount(cents: number): string {
  const euros = cents / 100;
  const text = new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: Number.isInteger(euros) ? 0 : 2,
    maximumFractionDigits: 2,
  })
    .format(euros)
    .replace(/\u202f/g, '\u00a0');
  return `${text}\u00a0€`;
}

/** Saisie d'un montant (« 1 450 », « 1450,5 », « 1 450 € ») → centimes ; `undefined` si illisible. */
export function parseAmount(text: string): number | null | undefined {
  const clean = text.replace(/[\s\u00a0\u202f€]/g, '').replace(',', '.');
  if (clean === '') return null;
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return undefined;
  return Math.round(Number(clean) * 100);
}

/** « 2 h 40 », « 35 min », « 3 j 4 h ». */
export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${formatInteger(minutes)} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    const rest = minutes % 60;
    return rest ? `${hours} h ${String(rest).padStart(2, '0')}` : `${hours} h`;
  }
  const days = Math.floor(hours / 24);
  const restHours = hours % 24;
  return restHours ? `${days} j ${restHours} h` : `${days} j`;
}

/** « 24 sept., 21:10 » (historique). */
export function formatEventDate(iso: string): string {
  const date = new Date(iso);
  const day = date.toLocaleDateString('fr-FR', {
    timeZone: TIME_ZONE,
    day: 'numeric',
    month: 'short',
  });
  const time = date.toLocaleTimeString('fr-FR', {
    timeZone: TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${day}, ${time}`;
}

/** « le 22 sept. à 18:42 » (demande initiale). */
export function formatOnDate(iso: string): string {
  return `le ${formatEventDate(iso).replace(', ', ' à ')}`;
}

/** « Samedi 27 septembre à 14:00 » (prochaine relance). */
export function formatLongDate(iso: string): string {
  const date = new Date(iso);
  const day = date.toLocaleDateString('fr-FR', {
    timeZone: TIME_ZONE,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  const time = date.toLocaleTimeString('fr-FR', {
    timeZone: TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${capitalize(day)} à ${time}`;
}

/** « 3 fois, dernière hier à 21:10 ». */
export function formatQuoteViews(count: number, lastAt: string | null, now = new Date()): string {
  const times = count > 1 ? `${formatInteger(count)} fois` : 'Une fois';
  if (!lastAt) return times;
  const days = daysBetween(now, new Date(lastAt));
  const time = new Date(lastAt).toLocaleTimeString('fr-FR', {
    timeZone: TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
  });
  const when =
    days === 0 ? `aujourd’hui à ${time}` : days === -1 ? `hier à ${time}` : formatOnDate(lastAt);
  return `${times}, ${count > 1 ? 'dernière ' : ''}${when}`;
}

export interface CardFooter {
  text: string;
  tone?: Tone;
}

/**
 * Ligne du bas d'une carte du kanban (maquette Prospects) : prochain rappel ou relance, devis
 * ouvert, motif de perte. Une relance du jour ou en retard est en rouge.
 */
export function cardFooter(lead: LeadListItem, now = new Date()): CardFooter | null {
  if (lead.status === 'LOST') {
    const reason = lead.lostReason?.trim();
    return reason
      ? { text: `Motif : ${reason.charAt(0).toLocaleLowerCase('fr-FR')}${reason.slice(1)}` }
      : null;
  }
  if (lead.status === 'WON' || lead.status === 'NEW') return null;

  const word = lead.status === 'TO_CALL' ? 'Rappel' : 'Relance';
  if (lead.nextFollowUpAt) {
    const date = new Date(lead.nextFollowUpAt);
    const days = daysBetween(now, date);
    if (days < 0) return { text: `${word} en retard`, tone: 'red' };
    if (days === 0) return { text: `${word} aujourd’hui à ${hour(date)}`, tone: 'red' };
    if (lead.status === 'QUOTE_SENT' && lead.quoteViews > 0) return quoteOpened(lead.quoteViews);
    if (days === 1)
      return { text: `${word} demain ${isMorning(date) ? 'matin' : `à ${hour(date)}`}` };
    if (days < 7) {
      return lead.status === 'TO_CALL'
        ? { text: `${word} ${weekday(date)}` }
        : { text: `${word} dans ${days} jours` };
    }
    return {
      text: `${word} le ${date.toLocaleDateString('fr-FR', { timeZone: TIME_ZONE, day: 'numeric', month: 'short' })}`,
    };
  }
  if (lead.status === 'QUOTE_SENT' && lead.quoteViews > 0) return quoteOpened(lead.quoteViews);
  return null;
}

function quoteOpened(views: number): CardFooter {
  return {
    text: views > 1 ? `Devis ouvert ${formatInteger(views)} fois` : 'Devis ouvert',
    tone: 'green',
  };
}

/** Pastille de l'historique : couleur du statut atteint, ou du type d'action. */
export function eventTone(event: LeadEventView): Tone {
  switch (event.type) {
    case 'LEAD_RECEIVED':
    case 'QUOTE_VIEWED':
      return 'green';
    case 'QUOTE_SENT':
      return 'violet';
    case 'STATUS_CHANGED':
      return event.data ? STATUS_TONES[event.data.to] : 'neutral';
    case 'NOTE':
      return 'neutral';
    default:
      return 'blue';
  }
}

export const STATUS_TONES: Readonly<Record<LeadStatus, Tone>> = {
  NEW: 'blue',
  TO_CALL: 'amber',
  QUOTE_SENT: 'violet',
  WON: 'green',
  LOST: 'neutral',
};

/**
 * Valeur d'un `<input type="datetime-local">` ↔ ISO. Le champ est lu et écrit dans le fuseau
 * du navigateur, dans les deux sens.
 */
export function toDateTimeLocal(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function fromDateTimeLocal(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** Nombre de jours de Paris entre `now` et `date` (0 : même jour ; 1 : demain ; -1 : hier). */
function daysBetween(now: Date, date: Date): number {
  const day = (d: Date) => Date.parse(d.toLocaleDateString('sv-SE', { timeZone: TIME_ZONE }));
  return Math.round((day(date) - day(now)) / 86_400_000);
}

function hour(date: Date): string {
  const [h, m] = date
    .toLocaleTimeString('fr-FR', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit' })
    .split(':');
  return m === '00' ? `${Number(h)}h` : `${Number(h)}h${m}`;
}

function isMorning(date: Date): boolean {
  return (
    Number(date.toLocaleTimeString('fr-FR', { timeZone: TIME_ZONE, hour: '2-digit' }).slice(0, 2)) <
    12
  );
}

function weekday(date: Date): string {
  return date.toLocaleDateString('fr-FR', { timeZone: TIME_ZONE, weekday: 'long' });
}

function capitalize(value: string): string {
  return value.charAt(0).toLocaleUpperCase('fr-FR') + value.slice(1);
}

/**
 * Historique du visiteur avant sa demande (mesure avancée, avec son consentement) :
 * « 3e visite, première le 2 sept. (30 jours avant) ».
 */
export function formatVisitHistory(
  visitCount: number | null,
  firstVisitAt: string | null,
  receivedAt: string,
): string | null {
  if (!visitCount) return null;
  if (visitCount === 1) return 'Première visite';
  if (!firstVisitAt) return `${visitCount}e visite`;
  const days = Math.floor((Date.parse(receivedAt) - Date.parse(firstVisitAt)) / 86_400_000);
  const delay = days < 1 ? 'le jour même' : `${days} jour${days > 1 ? 's' : ''} avant`;
  const day = formatEventDate(firstVisitAt).split(',')[0];
  return `${visitCount}e visite, première le ${day} (${delay})`;
}
