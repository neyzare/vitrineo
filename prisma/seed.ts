/**
 * Données de démonstration : « Plomberie Martin », le site des maquettes.
 * Lancer : pnpm prisma db seed (idempotent : le site de démo est recréé à chaque fois).
 *
 * Les maquettes décrivent la journée du 25 septembre 2026. Toutes les dates sont
 * décalées pour que ce jour devienne « aujourd'hui » : les écrans « 30 derniers jours »
 * restent remplis quel que soit le jour du seed.
 */
import 'dotenv/config';
import { hash } from '@node-rs/argon2';
import Redis from 'ioredis';
import { SITE_CACHE_KEYS } from '../libs/server/queues/src/lib/queues';
import { addDays, startOfParisDay } from '../libs/shared/types/src/lib/paris-time';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  PrismaClient,
  type LeadChannel,
  type LeadEventType,
  type LeadStatus,
  type Prisma,
  type TrafficSource,
} from '../libs/server/prisma/src/generated/client';
import {
  plumberModernContent,
  SITE_CONTENT_VERSION,
  type SiteContentInput,
  siteContentSchema,
} from '../libs/shared/site-schema/src';

const DEMO_SLUG = 'plomberie-martin';
const DEMO_EMAIL = 'julien@plomberie-martin.fr';
/** Mot de passe du compte de démo (développement uniquement ; le seed est refusé en production). */
const DEMO_PASSWORD = 'weboria-demo-2026';
/** Sous-domaines gratuits : `<slug>.<SITES_BASE_DOMAIN>` ; `localhost` en local (plomberie-martin.localhost:4300). */
const SUBDOMAIN_BASE = process.env['SITES_BASE_DOMAIN'] || 'localhost';

// ---------------------------------------------------------------------------
// Dates : le 25/09/2026 des maquettes devient aujourd'hui.
// ---------------------------------------------------------------------------

const DAY_MS = 86_400_000;
const MOCKUP_TODAY = Date.UTC(2026, 8, 25);
const today = new Date();
/** Aujourd'hui en jour de Paris (comme l'API) : minuit UTC de ce jour, pour les colonnes date. */
const PARIS_TODAY = today.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
const [PARIS_YEAR, PARIS_MONTH] = PARIS_TODAY.split('-').map(Number) as [number, number];
const TODAY = Date.parse(`${PARIS_TODAY}T00:00:00Z`);
const DAY_SHIFT_MS = TODAY - MOCKUP_TODAY;
/** Décalage en mois, pour les dates « au 1er du mois » (factures, rapports). */
const MONTH_SHIFT = (PARIS_YEAR - 2026) * 12 + (PARIS_MONTH - 1 - 8);

/** Date des maquettes (heure de Paris) décalée à aujourd'hui. */
function at(mockup: string): Date {
  return new Date(new Date(`${mockup}+02:00`).getTime() + DAY_SHIFT_MS);
}

/** Premier jour d'un mois des maquettes (month : 1-12), décalé du nombre de mois. */
function monthStart(year: number, month: number, day = 1): Date {
  return new Date(Date.UTC(year, month - 1 + MONTH_SHIFT, day));
}

/** Jour « aujourd'hui - n » à minuit UTC (colonnes @db.Date). */
function daysAgo(n: number): Date {
  return new Date(TODAY - n * DAY_MS);
}

const NOW = today.getTime();

/** Comme `at`, sans jamais dépasser l'instant présent : pour ce qui a déjà eu lieu. */
function past(mockup: string): Date {
  return new Date(Math.min(at(mockup).getTime(), NOW - 60_000));
}

/**
 * Ramène une date dans le mois calendaire en cours (sans dépasser maintenant). Sert aux
 * signatures de septembre des maquettes, pour que « signé ce mois-ci » reste juste quel
 * que soit le jour du seed.
 */
function inCurrentMonth(date: Date): Date {
  const monthStartMs = Date.UTC(PARIS_YEAR, PARIS_MONTH - 1, 1, 8);
  return new Date(Math.min(Math.max(date.getTime(), monthStartMs), NOW - 60_000));
}

/** Jour de Paris (AAAA-MM-JJ) d'un instant : clé des statistiques quotidiennes. */
function parisDay(date: Date): string {
  return date.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
}

// ---------------------------------------------------------------------------
// Répartitions déterministes (mêmes chiffres à chaque seed)
// ---------------------------------------------------------------------------

/** Répartit `total` selon `weights` en entiers dont la somme vaut exactement `total`. */
function distribute(total: number, weights: readonly number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  const raw = weights.map((w) => (total * w) / sum);
  const result = raw.map(Math.floor);
  let rest = total - result.reduce((a, b) => a + b, 0);
  const byRemainder = raw
    .map((value, index) => ({ index, remainder: value - Math.floor(value) }))
    .sort((a, b) => b.remainder - a.remainder);
  for (const { index } of byRemainder) {
    if (rest-- <= 0) break;
    result[index] = (result[index] ?? 0) + 1;
  }
  return result;
}

/** Poids d'un jour : activité plus faible le week-end, légère variation. */
function dayWeight(date: Date, seed: number): number {
  const weekday = date.getUTCDay();
  const weekend = weekday === 0 || weekday === 6 ? 0.65 : 1;
  return weekend * (1 + 0.25 * Math.sin(seed * 1.7));
}

function toRecord<K extends string>(keys: readonly K[], values: number[]): Record<K, number> {
  return Object.fromEntries(keys.map((key, i) => [key, values[i] ?? 0])) as Record<K, number>;
}

// ---------------------------------------------------------------------------
// Prospects (maquettes AppProspects, AppProspectsListe, AppAccueil)
// ---------------------------------------------------------------------------

interface DemoLead {
  name: string;
  subject: string;
  status: LeadStatus;
  channel: LeadChannel;
  trafficSource?: TrafficSource;
  receivedAt: string;
  amountEuros?: number;
  nextFollowUpAt?: string;
  firstContactAt?: string;
  isUrgent?: boolean;
  business?: boolean;
  lostReason?: string;
  city?: string;
  phone?: string;
  email?: string;
  message?: string;
  searchQuery?: string;
  landingPath?: string;
  pagesViewed?: string[];
  note?: string;
  /** Historique complet ; sinon un historique minimal est déduit du statut. */
  events?: { type: LeadEventType; at: string; data?: Prisma.InputJsonValue }[];
}

const LEADS: DemoLead[] = [
  // Nouveaux (3)
  {
    name: 'Sophie Lambert',
    subject: 'Fuite sous l’évier, besoin rapide',
    status: 'NEW',
    channel: 'QUOTE_FORM',
    trafficSource: 'GOOGLE_SEARCH',
    receivedAt: '2026-09-24T18:42:00',
    isUrgent: true,
    city: 'Orléans',
    phone: '06 39 98 00 01',
    message:
      'Bonjour, j’ai une fuite sous l’évier de la cuisine depuis ce matin. Pouvez-vous passer rapidement ?',
    searchQuery: 'dépannage fuite urgence',
    landingPath: '/depannage-fuite',
    pagesViewed: ['/depannage-fuite', '/contact'],
  },
  {
    name: 'Karim Benali',
    subject: 'Remplacement chauffe-eau 200 L',
    status: 'NEW',
    channel: 'QUOTE_FORM',
    trafficSource: 'GOOGLE_MAPS',
    receivedAt: '2026-09-25T09:15:00',
    city: 'Saint-Jean-de-Braye',
    phone: '06 39 98 00 02',
    landingPath: '/chauffe-eau',
    pagesViewed: ['/', '/chauffe-eau', '/contact'],
  },
  {
    name: 'Agence Riviera',
    subject: 'Contrat d’entretien, 12 logements',
    status: 'NEW',
    channel: 'CONTACT_FORM',
    trafficSource: 'DIRECT',
    receivedAt: '2026-09-25T11:03:00',
    business: true,
    city: 'Orléans',
    email: 'gestion@agence-riviera.example',
    landingPath: '/',
    pagesViewed: ['/', '/contact'],
  },
  // À rappeler (5)
  {
    name: 'Marc Dubois',
    subject: 'Salle de bain complète à refaire',
    status: 'TO_CALL',
    channel: 'MISSED_CALL',
    trafficSource: 'GOOGLE_SEARCH',
    receivedAt: '2026-09-21T16:20:00',
    nextFollowUpAt: '2026-09-25T14:00:00',
    city: 'Olivet',
    phone: '06 39 98 00 03',
  },
  {
    name: 'Léa Fontaine',
    subject: 'WC qui fuit en continu',
    status: 'TO_CALL',
    channel: 'QUOTE_FORM',
    trafficSource: 'GOOGLE_SEARCH',
    receivedAt: '2026-09-20T10:05:00',
    nextFollowUpAt: '2026-09-26T09:00:00',
    city: 'Orléans',
    phone: '06 39 98 00 04',
  },
  {
    name: 'Pierre Garnier',
    subject: 'Installation d’un adoucisseur',
    status: 'TO_CALL',
    channel: 'PHONE_CALL',
    trafficSource: 'GOOGLE_MAPS',
    receivedAt: '2026-09-19T15:40:00',
    nextFollowUpAt: '2026-09-29T10:00:00',
    city: 'Fleury-les-Aubrais',
    phone: '06 39 98 00 05',
  },
  {
    name: 'Isabelle Chevalier',
    subject: 'Robinet de douche à changer',
    status: 'TO_CALL',
    channel: 'QUOTE_FORM',
    trafficSource: 'GOOGLE_SEARCH',
    receivedAt: '2026-08-21T09:30:00',
    nextFollowUpAt: '2026-09-30T10:00:00',
    city: 'Orléans',
  },
  {
    name: 'Olivier Blanc',
    subject: 'Pression d’eau trop faible',
    status: 'TO_CALL',
    channel: 'CONTACT_FORM',
    trafficSource: 'SOCIAL',
    receivedAt: '2026-08-18T14:10:00',
    nextFollowUpAt: '2026-10-01T09:00:00',
    city: 'Olivet',
  },
  // Devis envoyés (6) : 9 450 € en cours
  {
    name: 'Nathalie Roy',
    subject: 'Rénovation salle d’eau',
    status: 'QUOTE_SENT',
    channel: 'QUOTE_FORM',
    trafficSource: 'GOOGLE_SEARCH',
    receivedAt: '2026-09-19T08:50:00',
    firstContactAt: '2026-09-19T11:30:00',
    amountEuros: 4800,
    nextFollowUpAt: '2026-09-27T10:00:00',
    city: 'Orléans',
  },
  {
    name: 'Camille Moreau',
    subject: 'Ballon thermodynamique',
    status: 'QUOTE_SENT',
    channel: 'QUOTE_FORM',
    trafficSource: 'GOOGLE_SEARCH',
    receivedAt: '2026-09-22T18:42:00',
    firstContactAt: '2026-09-22T19:05:00',
    amountEuros: 1450,
    nextFollowUpAt: '2026-09-27T18:30:00',
    city: 'Olivet',
    phone: '06 39 98 00 06',
    email: 'camille.moreau@example.com',
    message:
      'Bonjour, mon ballon d’eau chaude a plus de 15 ans et chauffe mal. J’aimerais un devis pour un ballon thermodynamique, idéalement avant l’hiver.',
    searchQuery: 'chauffe-eau thermodynamique prix',
    landingPath: '/chauffe-eau',
    pagesViewed: ['/chauffe-eau', '/contact'],
    note: 'Préfère être appelée après 18h. Maison de 2008, garage accessible pour le ballon.',
    events: [
      { type: 'LEAD_RECEIVED', at: '2026-09-22T18:42:00' },
      { type: 'CALL_OUTBOUND', at: '2026-09-22T19:05:00', data: { durationSec: 360 } },
      { type: 'QUOTE_SENT', at: '2026-09-23T10:12:00', data: { amountCents: 145_000 } },
      {
        type: 'STATUS_CHANGED',
        at: '2026-09-23T10:12:00',
        data: { from: 'NEW', to: 'QUOTE_SENT' },
      },
      { type: 'QUOTE_VIEWED', at: '2026-09-23T12:40:00' },
      { type: 'QUOTE_VIEWED', at: '2026-09-24T08:15:00' },
      { type: 'QUOTE_VIEWED', at: '2026-09-24T21:10:00' },
    ],
  },
  {
    name: 'Thomas Petit',
    subject: 'Remplacement chaudière gaz',
    status: 'QUOTE_SENT',
    channel: 'QUOTE_FORM',
    trafficSource: 'GOOGLE_MAPS',
    receivedAt: '2026-09-18T17:25:00',
    firstContactAt: '2026-09-18T18:10:00',
    amountEuros: 3200,
    city: 'Saint-Jean-de-Braye',
  },
  {
    name: 'Sandrine Faure',
    subject: 'Détartrage chauffe-eau',
    status: 'QUOTE_SENT',
    channel: 'PHONE_CALL',
    trafficSource: 'DIRECT',
    receivedAt: '2026-08-14T10:00:00',
    firstContactAt: '2026-08-14T10:00:00',
    city: 'Orléans',
  },
  {
    name: 'Bruno Lefèvre',
    subject: 'Remplacement ballon 150 L',
    status: 'QUOTE_SENT',
    channel: 'QUOTE_FORM',
    trafficSource: 'GOOGLE_SEARCH',
    receivedAt: '2026-08-10T19:20:00',
    firstContactAt: '2026-08-11T08:45:00',
    city: 'Olivet',
  },
  {
    name: 'Claire Vincent',
    subject: 'Évier et mitigeur cuisine',
    status: 'QUOTE_SENT',
    channel: 'CONTACT_FORM',
    trafficSource: 'GOOGLE_SEARCH',
    receivedAt: '2026-08-06T13:35:00',
    firstContactAt: '2026-08-06T16:00:00',
    city: 'Orléans',
  },
  // Gagnés (8) : 3 400 € signés ce mois-ci
  {
    name: 'Hugo Bernard',
    subject: 'Débouchage canalisation',
    status: 'WON',
    channel: 'PHONE_CALL',
    trafficSource: 'GOOGLE_SEARCH',
    receivedAt: '2026-09-16T08:10:00',
    firstContactAt: '2026-09-16T08:10:00',
    amountEuros: 180,
    city: 'Orléans',
  },
  {
    name: 'Résidence Les Tilleuls',
    subject: 'Colonne d’eau, parties communes',
    status: 'WON',
    channel: 'CONTACT_FORM',
    trafficSource: 'DIRECT',
    receivedAt: '2026-09-12T09:45:00',
    firstContactAt: '2026-09-12T11:20:00',
    amountEuros: 2900,
    business: true,
    city: 'Orléans',
  },
  {
    name: 'Emma Leroy',
    subject: 'Robinetterie cuisine',
    status: 'WON',
    channel: 'QUOTE_FORM',
    trafficSource: 'GOOGLE_SEARCH',
    receivedAt: '2026-09-10T18:05:00',
    firstContactAt: '2026-09-10T19:00:00',
    amountEuros: 320,
    city: 'Olivet',
  },
  {
    name: 'François Martinez',
    subject: 'Recherche de fuite',
    status: 'WON',
    channel: 'PHONE_CALL',
    trafficSource: 'GOOGLE_MAPS',
    receivedAt: '2026-08-12T07:55:00',
    firstContactAt: '2026-08-12T07:55:00',
    amountEuros: 240,
    city: 'Orléans',
  },
  {
    name: 'Aurélie Masson',
    subject: 'Salle de bain PMR',
    status: 'WON',
    channel: 'QUOTE_FORM',
    trafficSource: 'GOOGLE_SEARCH',
    receivedAt: '2026-08-04T20:15:00',
    firstContactAt: '2026-08-05T09:10:00',
    amountEuros: 6200,
    city: 'Saint-Jean-de-Braye',
  },
  {
    name: 'Julien Girard',
    subject: 'Chauffe-eau électrique',
    status: 'WON',
    channel: 'QUOTE_FORM',
    trafficSource: 'GOOGLE_MAPS',
    receivedAt: '2026-07-28T12:30:00',
    firstContactAt: '2026-07-28T14:00:00',
    amountEuros: 1100,
    city: 'Fleury-les-Aubrais',
  },
  {
    name: 'Nadia Haddad',
    subject: 'WC suspendu',
    status: 'WON',
    channel: 'CONTACT_FORM',
    trafficSource: 'SOCIAL',
    receivedAt: '2026-07-21T10:40:00',
    firstContactAt: '2026-07-21T15:30:00',
    amountEuros: 890,
    city: 'Orléans',
  },
  {
    name: 'Laurent Morel',
    subject: 'Débouchage urgent',
    status: 'WON',
    channel: 'MISSED_CALL',
    trafficSource: 'GOOGLE_SEARCH',
    receivedAt: '2026-07-13T22:05:00',
    firstContactAt: '2026-07-14T07:45:00',
    amountEuros: 210,
    city: 'Olivet',
  },
  // Perdus (4)
  {
    name: 'Julie Mercier',
    subject: 'Salle de bain PMR',
    status: 'LOST',
    channel: 'QUOTE_FORM',
    trafficSource: 'GOOGLE_SEARCH',
    receivedAt: '2026-09-05T14:30:00',
    firstContactAt: '2026-09-05T17:00:00',
    lostReason: 'Budget trop élevé',
    city: 'Orléans',
  },
  {
    name: 'Antoine Roux',
    subject: 'Fuite de toiture, hors métier',
    status: 'LOST',
    channel: 'CONTACT_FORM',
    trafficSource: 'DIRECT',
    receivedAt: '2026-09-02T11:15:00',
    firstContactAt: '2026-09-02T14:00:00',
    lostReason: 'Hors prestations',
    city: 'Olivet',
  },
  {
    name: 'Sylvie Garcia',
    subject: 'Plancher chauffant',
    status: 'LOST',
    channel: 'QUOTE_FORM',
    trafficSource: 'GOOGLE_SEARCH',
    receivedAt: '2026-08-08T09:00:00',
    firstContactAt: '2026-08-08T18:20:00',
    lostReason: 'A choisi un autre artisan',
    city: 'Orléans',
  },
  {
    name: 'Yann Perrin',
    subject: 'Remplacement radiateurs',
    status: 'LOST',
    channel: 'MISSED_CALL',
    trafficSource: 'GOOGLE_MAPS',
    receivedAt: '2026-07-30T13:50:00',
    lostReason: 'Pas de réponse au rappel',
    city: 'Saint-Jean-de-Braye',
  },
];

interface TimelineEvent {
  type: LeadEventType;
  at: Date;
  data?: Prisma.InputJsonValue;
}

/** Date de signature d'un prospect gagné : le lendemain du premier contact. */
function wonAt(lead: DemoLead, contactedAt: Date): Date {
  const next = new Date(contactedAt.getTime() + DAY_MS);
  const signedInMockupMonth = lead.receivedAt.startsWith('2026-09');
  const date = signedInMockupMonth ? inCurrentMonth(next) : next;
  return new Date(Math.max(Math.min(date.getTime(), NOW - 60_000), contactedAt.getTime()));
}

/**
 * Historique d'un prospect, trié. Détaillé quand la maquette le donne (Camille Moreau),
 * sinon déduit du statut : NEW -> TO_CALL, NEW -> QUOTE_SENT (-> WON) ou NEW -> LOST.
 */
function timeline(lead: DemoLead): TimelineEvent[] {
  if (lead.events) {
    return lead.events.map((event) => ({ ...event, at: past(event.at) }));
  }
  const receivedAt = past(lead.receivedAt);
  const contactedAt = lead.firstContactAt ? past(lead.firstContactAt) : receivedAt;
  const events: TimelineEvent[] = [{ type: 'LEAD_RECEIVED', at: receivedAt }];
  if (lead.firstContactAt) {
    events.push({ type: 'CALL_OUTBOUND', at: contactedAt, data: { durationSec: 240 } });
  }
  const statusChange = (from: LeadStatus, to: LeadStatus, at: Date): void => {
    events.push({ type: 'STATUS_CHANGED', at, data: { from, to } });
  };
  switch (lead.status) {
    case 'NEW':
      break;
    case 'TO_CALL':
    case 'LOST':
      statusChange('NEW', lead.status, contactedAt);
      break;
    case 'QUOTE_SENT':
    case 'WON':
      events.push({
        type: 'QUOTE_SENT',
        at: contactedAt,
        data: lead.amountEuros ? { amountCents: lead.amountEuros * 100 } : {},
      });
      statusChange('NEW', 'QUOTE_SENT', contactedAt);
      if (lead.status === 'WON') statusChange('QUOTE_SENT', 'WON', wonAt(lead, contactedAt));
      break;
  }
  return events.sort((a, b) => a.at.getTime() - b.at.getTime());
}

// ---------------------------------------------------------------------------
// Statistiques (maquettes AppAccueil, AppVisibilite)
// ---------------------------------------------------------------------------

const SOURCES = ['GOOGLE_SEARCH', 'GOOGLE_MAPS', 'DIRECT', 'SOCIAL', 'OTHER'] as const;
const SOURCE_SHARES = [48, 27, 14, 8, 3];
/**
 * Pages réelles des sites (voir SITE_PAGE_LABELS) ; « * » : autres pages, comme les regroupe
 * l'agrégation. Idem pour les communes au-delà des principales.
 */
const PATHS = ['/', '/merci', '/mentions-legales', '/confidentialite', '*'];
const PATH_SHARES = [812, 96, 34, 22, 18];
const CITIES = ['Orléans', 'Olivet', 'Saint-Jean-de-Braye', 'Fleury-les-Aubrais', '*'];
const CITY_SHARES = [38, 14, 11, 9, 28];

/** 30 derniers jours (dont aujourd'hui) puis les 30 précédents, pour les comparaisons. */
const PERIODS = [
  { offset: 0, visits: 1284, callClicks: 23, formSubmits: 11 },
  { offset: 30, visits: 1189, callClicks: 20, formSubmits: 9 },
];

/** `leadsByDay` : nombre de prospects reçus par jour de Paris, calculé depuis LEADS. */
function buildDailyStats(
  siteId: string,
  leadsByDay: ReadonlyMap<string, number>,
): Prisma.DailyStatCreateManyInput[] {
  const rows: Prisma.DailyStatCreateManyInput[] = [];
  for (const period of PERIODS) {
    const days = Array.from({ length: 30 }, (_, i) => daysAgo(period.offset + 29 - i));
    const weights = days.map((day, i) => dayWeight(day, i + period.offset));
    const visits = distribute(period.visits, weights);
    const calls = distribute(period.callClicks, weights);
    const forms = distribute(period.formSubmits, weights);
    days.forEach((date, i) => {
      const dayVisits = visits[i] ?? 0;
      const pageViews = Math.round(dayVisits * 2.6);
      const [mobile = 0, desktop = 0, tablet = 0] = distribute(dayVisits, [71, 24, 5]);
      rows.push({
        siteId,
        date,
        visits: dayVisits,
        pageViews,
        callClicks: calls[i] ?? 0,
        emailClicks: i % 9 === 0 ? 1 : 0,
        formSubmits: forms[i] ?? 0,
        leads: leadsByDay.get(date.toISOString().slice(0, 10)) ?? 0,
        mobileVisits: mobile,
        desktopVisits: desktop,
        tabletVisits: tablet,
        visitsBySource: toRecord(SOURCES, distribute(dayVisits, SOURCE_SHARES)),
        pageViewsByPath: toRecord(PATHS, distribute(pageViews, PATH_SHARES)),
        visitsByCity: toRecord(CITIES, distribute(dayVisits, CITY_SHARES)),
        // 1 min 42 par visite en moyenne (maquette), un peu variable d'un jour à l'autre.
        engagedSeconds: dayVisits * (96 + (i % 5) * 3),
      });
    });
  }
  return rows;
}

/** Recherches Google sur 30 jours ; `gain` = places gagnées par rapport aux 30 jours précédents. */
const SEARCH_QUERIES = [
  { query: 'plombier orléans', impressions: 1240, clicks: 38, position: 4.2, gain: 2 },
  { query: 'dépannage fuite urgence', impressions: 610, clicks: 21, position: 6.8, gain: 5 },
  { query: 'remplacement chauffe-eau prix', impressions: 488, clicks: 17, position: 5.1, gain: 1 },
  { query: 'débouchage canalisation 45', impressions: 302, clicks: 12, position: 8.3, gain: -1 },
  { query: 'plombier dimanche', impressions: 290, clicks: 9, position: 11.4, gain: 3 },
  { query: 'ballon thermodynamique orléans', impressions: 205, clicks: 8, position: 9.0, gain: 6 },
];

function buildSearchQueryStats(siteId: string): Prisma.SearchQueryStatCreateManyInput[] {
  const rows: Prisma.SearchQueryStatCreateManyInput[] = [];
  for (const period of PERIODS) {
    const days = Array.from({ length: 30 }, (_, i) => daysAgo(period.offset + 29 - i));
    const weights = days.map((day, i) => dayWeight(day, i + 3));
    const previous = period.offset > 0;
    for (const item of SEARCH_QUERIES) {
      const scale = previous ? 0.9 : 1;
      const impressions = distribute(Math.round(item.impressions * scale), weights);
      const clicks = distribute(Math.round(item.clicks * scale), weights);
      const position = previous ? item.position + item.gain : item.position;
      days.forEach((date, i) => {
        if ((impressions[i] ?? 0) === 0) return;
        rows.push({
          siteId,
          date,
          query: item.query,
          impressions: impressions[i] ?? 0,
          clicks: clicks[i] ?? 0,
          position: Math.round((position + Math.sin(i) * 0.4) * 10) / 10,
        });
      });
    }
  }
  return rows;
}

/**
 * Événements bruts de la veille et du jour (jusqu'à maintenant) : ces deux jours ne sont pas
 * dans DailyStat, le worker les calcule (agrégation horaire). Une visite = une première page
 * vue (`isEntry`) suivie de 1 à 3 pages, du temps passé et parfois d'un clic « Appeler ».
 */
function buildAnalyticsEvents(siteId: string): Prisma.AnalyticsEventCreateManyInput[] {
  const rows: Prisma.AnalyticsEventCreateManyInput[] = [];
  const devices = ['MOBILE', 'DESKTOP', 'TABLET'] as const;
  // Minuit de Paris, la veille.
  const start = startOfParisDay(addDays(PARIS_TODAY, -1)).getTime();
  const visits = Math.floor((NOW - start) / (32 * 60_000));
  for (let i = 0; i < visits; i++) {
    const at = start + i * 32 * 60_000 + 60_000;
    const device = devices[i % 10 < 7 ? 0 : i % 10 < 9 ? 1 : 2] ?? 'MOBILE';
    const trafficSource =
      SOURCES[i % 5 === 0 ? 1 : i % 7 === 0 ? 2 : i % 11 === 0 ? 3 : 0] ?? 'DIRECT';
    const city = CITIES[i % 5] === '*' ? 'Saran' : (CITIES[i % 5] ?? null);
    const pages = 1 + (i % 3);
    for (let page = 0; page < pages; page++) {
      const createdAt = new Date(at + page * 40_000);
      const path =
        page === 0 ? '/' : (['/', '/mentions-legales', '/confidentialite'][i % 3] ?? '/');
      rows.push({
        siteId,
        type: 'PAGE_VIEW',
        path,
        trafficSource,
        device,
        isEntry: page === 0,
        city: page === 0 ? city : null,
        createdAt,
      });
      rows.push({
        siteId,
        type: 'ENGAGEMENT',
        path,
        trafficSource,
        device,
        engagedSeconds: 30 + ((i * 17 + page * 7) % 45),
        createdAt: new Date(createdAt.getTime() + 35_000),
      });
    }
    if (i % 12 === 5) {
      rows.push({
        siteId,
        type: 'CALL_CLICK',
        path: '/',
        trafficSource,
        device,
        createdAt: new Date(at + 20_000),
      });
    }
  }
  return rows.filter((row) => (row.createdAt as Date).getTime() <= NOW);
}

// ---------------------------------------------------------------------------
// Conseils, rapports, facturation (maquettes AppConseils, AppAbonnement)
// ---------------------------------------------------------------------------

const REPORTS = [
  {
    month: 6,
    headline: 'Premier rapport',
    summary:
      'Votre site est en ligne depuis un mois : premières demandes et premières recherches Google.',
    leads: 6,
    advices: 3,
    highlights: ['Vos premières demandes sont arrivées par Google Maps.'],
  },
  {
    month: 7,
    headline: 'Des demandes en hausse',
    summary: '9 demandes et une visibilité qui progresse sur Orléans.',
    leads: 9,
    advices: 4,
    highlights: ['Les recherches « plombier Orléans » vous trouvent de plus en plus.'],
  },
  {
    month: 8,
    headline: 'Votre site se fait une place sur Google',
    summary: '11 demandes et une position moyenne qui passe de 9,4 à 8,6.',
    leads: 11,
    advices: 5,
    highlights: [
      'La page Chauffe-eau attire des visites depuis Google.',
      'Votre délai moyen de rappel a baissé.',
    ],
  },
];

/** Avis Google de démonstration (maquette AppConseils : 2 avis de septembre sans réponse). */
const REVIEWS: {
  authorName: string;
  rating: number;
  comment: string;
  publishedAt: string;
  reply?: string;
}[] = [
  {
    authorName: 'Sophie L.',
    rating: 5,
    comment: 'Intervention rapide un dimanche pour une fuite. Travail propre, je recommande.',
    publishedAt: '2026-09-21T18:30:00',
  },
  {
    authorName: 'Marc D.',
    rating: 4,
    comment: 'Bon travail sur le chauffe-eau, un peu de retard au rendez-vous.',
    publishedAt: '2026-09-14T09:10:00',
  },
  {
    authorName: 'Nadia B.',
    rating: 5,
    comment: 'Très professionnel, devis clair et respecté.',
    publishedAt: '2026-08-02T16:00:00',
    reply: 'Merci beaucoup pour votre confiance, à bientôt !',
  },
  {
    authorName: 'Thomas R.',
    rating: 5,
    comment: 'Dépannage efficace, prix correct.',
    publishedAt: '2026-07-11T11:20:00',
    reply: 'Merci pour votre retour, ravi d’avoir pu vous dépanner rapidement.',
  },
];

interface DemoAdvice {
  /** Identifiant stable : la détection et le rapport ne reproposent pas ce conseil. */
  key?: string;
  title: string;
  body: string;
  expectedEffect: string;
  status: 'TODO' | 'APPLIED' | 'IGNORED';
  impact: 'LOW' | 'MEDIUM' | 'HIGH';
  reportMonth?: number;
  action?: Prisma.InputJsonValue;
}

const ADVICES: DemoAdvice[] = [
  {
    key: 'add-emergency-section',
    title: 'Ajoutez une section « Urgences 7j/7 »',
    body: '31 visiteurs sont arrivés en cherchant « dépannage urgent » ou « plombier dimanche ». Votre site ne mentionne pas vos interventions d’urgence au-dessus de la ligne de flottaison.',
    expectedEffect: 'Plus d’appels depuis mobile',
    status: 'TODO',
    impact: 'HIGH',
    action: { type: 'ADD_SECTION', section: 'emergency' },
  },
  {
    key: 'reply-reviews-demo',
    title: 'Répondez à vos 2 derniers avis Google',
    body: 'Deux avis de septembre n’ont pas de réponse. Répondre montre que vous êtes réactif, et Google en tient compte dans le classement local.',
    expectedEffect: 'Meilleure image sur Google Maps',
    status: 'TODO',
    impact: 'MEDIUM',
    action: { type: 'REPLY_REVIEWS' },
  },
  {
    key: 'faster-friday-callback',
    title: 'Rappelez plus vite le vendredi',
    body: 'Vos demandes du vendredi attendent en moyenne 9 h avant rappel, contre 2 h les autres jours. Deux d’entre elles ont été perdues ce mois-ci.',
    expectedEffect: 'Moins de prospects perdus',
    status: 'TODO',
    impact: 'MEDIUM',
    action: { type: 'ENABLE_SMS_REMINDER' },
  },
  {
    title: 'Ajoutez des photos de chantiers récents',
    body: 'Les visiteurs qui ouvrent la page Réalisations contactent deux fois plus souvent. Vos photos datent de plus de 6 mois.',
    expectedEffect: 'Des demandes plus qualifiées',
    status: 'APPLIED',
    impact: 'MEDIUM',
    reportMonth: 7,
    action: { type: 'OPEN_PAGE', path: '/realisations' },
  },
  {
    title: 'Affichez votre numéro en haut de page sur mobile',
    body: '71 % de vos visiteurs sont sur téléphone.',
    expectedEffect: 'Plus d’appels',
    status: 'APPLIED',
    impact: 'HIGH',
    reportMonth: 6,
  },
  {
    title: 'Créez une page « Chauffe-eau »',
    body: 'Les recherches sur le chauffe-eau progressent autour d’Orléans.',
    expectedEffect: 'Plus de visites depuis Google',
    status: 'APPLIED',
    impact: 'HIGH',
    reportMonth: 6,
  },
  {
    title: 'Indiquez vos délais d’intervention',
    body: 'Les visiteurs cherchent à savoir si vous pouvez venir vite.',
    expectedEffect: 'Plus de demandes urgentes',
    status: 'APPLIED',
    impact: 'MEDIUM',
    reportMonth: 7,
  },
  {
    title: 'Ajoutez la mention Artisan RGE',
    body: 'Elle rassure pour les travaux de chauffage et donne accès aux aides.',
    expectedEffect: 'Meilleure confiance',
    status: 'APPLIED',
    impact: 'LOW',
    reportMonth: 7,
  },
  {
    title: 'Listez les communes où vous intervenez',
    body: 'Olivet et Saint-Jean-de-Braye représentent un quart de vos visites.',
    expectedEffect: 'Meilleur référencement local',
    status: 'APPLIED',
    impact: 'MEDIUM',
    reportMonth: 7,
  },
  {
    title: 'Demandez un avis après chaque chantier',
    body: 'Votre note est excellente, mais le nombre d’avis progresse lentement.',
    expectedEffect: 'Plus de visibilité sur Google Maps',
    status: 'APPLIED',
    impact: 'MEDIUM',
    reportMonth: 7,
  },
  {
    title: 'Proposez un contrat d’entretien',
    body: 'Des syndics vous ont contacté pour plusieurs logements.',
    expectedEffect: 'Revenus récurrents',
    status: 'IGNORED',
    impact: 'LOW',
    reportMonth: 7,
  },
  {
    title: 'Publiez vos tarifs indicatifs',
    body: 'Les visiteurs comparent les prix avant d’appeler.',
    expectedEffect: 'Des demandes mieux ciblées',
    status: 'IGNORED',
    impact: 'LOW',
    reportMonth: 7,
  },
];

/** Factures : 29 € HT (Essentiel) en juin-juillet, puis 59 € HT (Pro). TVA 20 %. */
const INVOICES = [
  { month: 6, exclTaxCents: 2900 },
  { month: 7, exclTaxCents: 2900 },
  { month: 8, exclTaxCents: 5900 },
  { month: 9, exclTaxCents: 5900 },
];

// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  const connectionString = process.env['DATABASE_URL'];
  if (!connectionString) throw new Error('DATABASE_URL manquant (voir .env.example).');
  if (process.env['NODE_ENV'] === 'production' && process.env['ALLOW_DEMO_SEED'] !== 'true') {
    throw new Error('Seed de démo refusé en production (ALLOW_DEMO_SEED=true pour forcer).');
  }
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

  try {
    await prisma.$transaction(
      async (tx) => {
        // Idempotence : on repart d'un site de démo vide (cascade sur toutes les tables métier).
        // On ne supprime le site que s'il appartient bien à l'utilisateur de démo.
        const existing = await tx.site.findUnique({
          where: { slug: DEMO_SLUG },
          select: { id: true, members: { select: { user: { select: { email: true } } } } },
        });
        if (existing) {
          const owners = existing.members.map((member) => member.user.email);
          if (owners.some((email) => email !== DEMO_EMAIL)) {
            throw new Error(`Le site « ${DEMO_SLUG} » n'est pas le site de démo : seed annulé.`);
          }
          await tx.site.delete({ where: { id: existing.id } });
        }
        await tx.user.deleteMany({ where: { email: DEMO_EMAIL } });

        const user = await tx.user.create({
          data: {
            email: DEMO_EMAIL,
            firstName: 'Julien',
            lastName: 'Martin',
            phone: '06 39 98 00 00',
            // Mêmes paramètres Argon2id que l'API (apps/api/src/auth/password-hasher.service.ts).
            passwordHash: await hash(DEMO_PASSWORD, {
              memoryCost: 19_456,
              timeCost: 2,
              parallelism: 1,
            }),
            emailVerifiedAt: at('2026-05-28T10:00:00'),
          },
        });

        const site = await tx.site.create({
          data: {
            name: 'Plomberie Martin',
            slug: DEMO_SLUG,
            trade: 'plombier',
            style: 'MODERN',
            primaryColor: '#0B3B33',
            status: 'ACTIVE',
            leadRetentionMonths: 36,
            createdAt: at('2026-05-28T10:00:00'),
            members: { create: { userId: user.id, role: 'OWNER' } },
          },
        });
        const siteId = site.id;

        // Contenu : version 1 en ligne depuis 3 jours, version 2 en brouillon.
        const content = siteContentSchema.parse(demoContent());
        const published = await tx.siteContent.create({
          data: {
            siteId,
            version: 1,
            status: 'PUBLISHED',
            schemaVersion: SITE_CONTENT_VERSION,
            data: content,
            primaryColor: site.primaryColor,
            style: site.style,
            publishedAt: at('2026-09-22T09:00:00'),
          },
        });
        await tx.siteContent.create({
          data: {
            siteId,
            version: 2,
            status: 'DRAFT',
            schemaVersion: SITE_CONTENT_VERSION,
            data: content,
            primaryColor: site.primaryColor,
            style: site.style,
          },
        });
        await tx.site.update({ where: { id: siteId }, data: { publishedContentId: published.id } });

        await tx.domain.createMany({
          data: [
            {
              siteId,
              hostname: 'plomberie-martin.fr',
              type: 'CUSTOM',
              status: 'ACTIVE',
              isPrimary: true,
              managedByWeboria: true,
              // Domaine de démo : ne jamais déclencher de renouvellement réel.
              autoRenew: false,
              verifiedAt: monthStart(2026, 3, 12),
              registeredAt: monthStart(2026, 3, 12),
              expiresAt: monthStart(2027, 3, 12),
            },
            {
              siteId,
              hostname: `${DEMO_SLUG}.${SUBDOMAIN_BASE}`,
              type: 'SUBDOMAIN',
              status: 'ACTIVE',
              verifiedAt: at('2026-05-28T10:00:00'),
            },
          ],
        });

        const leadsByDay = new Map<string, number>();
        for (const lead of LEADS) {
          const events = timeline(lead);
          const receivedAt = past(lead.receivedAt);
          const lastStatusChange = events.filter((event) => event.type === 'STATUS_CHANGED').at(-1);
          const lastEvent = events.at(-1);
          const day = parisDay(receivedAt);
          leadsByDay.set(day, (leadsByDay.get(day) ?? 0) + 1);
          const created = await tx.lead.create({
            data: {
              siteId,
              name: lead.name,
              customerType: lead.business ? 'BUSINESS' : 'INDIVIDUAL',
              email: lead.email ?? null,
              phone: lead.phone ?? null,
              city: lead.city ?? null,
              subject: lead.subject,
              message: lead.message ?? null,
              isUrgent: lead.isUrgent ?? false,
              channel: lead.channel,
              trafficSource: lead.trafficSource ?? null,
              searchQuery: lead.searchQuery ?? null,
              landingPath: lead.landingPath ?? null,
              pagesViewed: lead.pagesViewed ?? [],
              status: lead.status,
              amountCents: lead.amountEuros ? lead.amountEuros * 100 : null,
              nextFollowUpAt: lead.nextFollowUpAt ? at(lead.nextFollowUpAt) : null,
              lostReason: lead.lostReason ?? null,
              note: lead.note ?? null,
              receivedAt,
              firstContactAt: lead.firstContactAt ? past(lead.firstContactAt) : null,
              statusChangedAt: lastStatusChange?.at ?? receivedAt,
              lastActivityAt: lastEvent?.at ?? receivedAt,
              createdAt: receivedAt,
            },
          });
          await tx.leadEvent.createMany({
            data: events.map((event) => ({
              siteId,
              leadId: created.id,
              type: event.type,
              data: event.data,
              authorId:
                event.type === 'LEAD_RECEIVED' || event.type === 'QUOTE_VIEWED' ? null : user.id,
              occurredAt: event.at,
            })),
          });
        }

        // Veille et jour même : calculés par le worker à partir des événements bruts.
        await tx.dailyStat.createMany({
          data: buildDailyStats(siteId, leadsByDay).filter(
            (row) => (row.date as Date).getTime() < TODAY - DAY_MS,
          ),
        });
        await tx.searchQueryStat.createMany({ data: buildSearchQueryStats(siteId) });
        await tx.analyticsEvent.createMany({ data: buildAnalyticsEvents(siteId) });

        const reportIds = new Map<number, string>();
        for (const report of REPORTS) {
          const created = await tx.monthlyReport.create({
            data: {
              siteId,
              month: monthStart(2026, report.month),
              headline: report.headline,
              summary: report.summary,
              highlights: report.highlights,
              metrics: { leads: report.leads, leadsPrevious: null, wonLeads: 0 },
              sentAt: monthStart(2026, report.month + 1),
            },
          });
          reportIds.set(report.month, created.id);
        }

        await tx.advice.createMany({
          data: ADVICES.map((advice, i) => ({
            siteId,
            reportId: advice.reportMonth ? reportIds.get(advice.reportMonth) : null,
            key: advice.key ?? null,
            title: advice.title,
            body: advice.body,
            expectedEffect: advice.expectedEffect,
            impact: advice.impact,
            status: advice.status,
            action: advice.action,
            createdAt: advice.reportMonth
              ? monthStart(2026, advice.reportMonth + 1)
              : at(`2026-09-${String(20 + i).padStart(2, '0')}T08:00:00`),
            resolvedAt:
              advice.status === 'TODO'
                ? null
                : new Date(
                    Math.min(monthStart(2026, (advice.reportMonth ?? 7) + 1, 10).getTime(), NOW),
                  ),
          })),
        });

        // Avis Google (synchro Business Profile à venir) : deux avis de septembre sans réponse.
        await tx.review.createMany({
          data: REVIEWS.map((review, i) => ({
            siteId,
            externalId: `demo-review-${i + 1}`,
            authorName: review.authorName,
            rating: review.rating,
            comment: review.comment,
            publishedAt: past(review.publishedAt),
            reply: review.reply ?? null,
            repliedAt: review.reply ? past(review.publishedAt) : null,
          })),
        });

        await tx.site.update({
          where: { id: siteId },
          data: { stripeCustomerId: 'cus_demo_plomberie_martin' },
        });
        const subscription = await tx.subscription.create({
          data: {
            siteId,
            plan: 'pro',
            interval: 'MONTH',
            status: 'ACTIVE',
            stripeSubscriptionId: 'sub_demo_plomberie_martin',
            currentPeriodStart: monthStart(2026, 9),
            currentPeriodEnd: monthStart(2026, 10),
            cardBrand: 'visa',
            cardLast4: '4242',
            cardExpMonth: 8,
            cardExpYear: 2028,
          },
        });

        await tx.invoice.createMany({
          data: INVOICES.map((invoice) => {
            const taxCents = Math.round(invoice.exclTaxCents * 0.2);
            const issuedAt = monthStart(2026, invoice.month);
            const period = issuedAt.toISOString().slice(0, 7).replace('-', '_');
            return {
              siteId,
              subscriptionId: subscription.id,
              stripeInvoiceId: `in_demo_${period}`,
              number: `VIT-${period.replace('_', '-')}`,
              status: 'PAID',
              amountExclTaxCents: invoice.exclTaxCents,
              taxCents,
              amountInclTaxCents: invoice.exclTaxCents + taxCents,
              issuedAt,
              paidAt: issuedAt,
            };
          }),
        });

        await tx.notificationSettings.create({
          data: {
            siteId,
            emailOnLead: true,
            smsOnUrgentLead: true,
            pushOnLead: true,
            followUpReminder: true,
            followUpDelayMinutes: 120,
            weeklyDigest: true,
            monthlyReport: true,
            adHocAdvice: true,
          },
        });

        // Jetons OAuth volontairement absents : ils seront chiffrés par l'API (étape 08).
        await tx.integration.create({
          data: {
            siteId,
            provider: 'GOOGLE_SEARCH_CONSOLE',
            status: 'CONNECTED',
            accountEmail: DEMO_EMAIL,
            externalId: 'sc-domain:plomberie-martin.fr',
            scopes: ['https://www.googleapis.com/auth/webmasters.readonly'],
            lastSyncedAt: at('2026-09-25T06:00:00'),
          },
        });
      },
      { timeout: 60_000 },
    );

    await clearDemoSiteCache();
    console.log(`Seed : site de démo « Plomberie Martin » créé (${LEADS.length} prospects).`);
    console.log(`Connexion : ${DEMO_EMAIL} / ${DEMO_PASSWORD}`);
  } finally {
    await prisma.$disconnect();
  }
}

/**
 * Le site de démo est recréé avec un nouvel identifiant : les entrées du cache de rendu de
 * ses domaines (hôte → ancien site) sont supprimées, sinon il répondrait 404 jusqu'à leur
 * expiration. Redis absent : rien à vider.
 */
async function clearDemoSiteCache(): Promise<void> {
  const url = process.env['REDIS_URL'];
  if (!url) return;
  const redis = new Redis(url, { maxRetriesPerRequest: 1, lazyConnect: true });
  try {
    await redis.connect();
    await redis.del(
      ...['plomberie-martin.fr', `${DEMO_SLUG}.${SUBDOMAIN_BASE}`].map(SITE_CACHE_KEYS.host),
    );
  } catch (error) {
    console.warn(`Cache des sites non vidé (Redis indisponible) : ${String(error)}`);
  } finally {
    redis.disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});

/** Contenu du site de démo : template plombier « Moderne », rempli comme la maquette AppMonSite. */
function demoContent(): SiteContentInput {
  const content = plumberModernContent({
    business: {
      name: 'Plomberie Martin',
      phone: '02 38 12 34 56',
      email: 'contact@plomberie-martin.fr',
      address: { street: '14 rue des Carmes', postalCode: '45000', city: 'Orléans' },
      hours: [
        {
          days: ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'],
          opens: '08:00',
          closes: '19:00',
        },
      ],
      hoursNote: 'Urgences 7j/7',
      legal: {
        legalName: 'Plomberie Martin',
        legalForm: 'EURL',
        siret: '812 345 678 00019',
        vatNumber: 'FR 12 812345678',
        registration: 'RCS Orléans 812 345 678',
        shareCapital: '5 000 €',
        director: 'Julien Martin',
        insurance: {
          insurer: 'MAAF Pro',
          policyNumber: 'DEC-2024-45871',
          coverage: 'France métropolitaine',
        },
        mediator: {
          name: 'Médiateur de la consommation CNPM',
          url: 'https://www.cnpm-mediation-consommation.eu',
        },
      },
    },
    // Réponses de l'artisan de démo à l'onboarding (aucune promesse par défaut).
    rge: true,
    emergency247: true,
    interventionDelay: '1 h',
    freeQuote: true,
    cities: [
      'Orléans',
      'Olivet',
      'Saint-Jean-de-Braye',
      'Fleury-les-Aubrais',
      'Saran',
      'Saint-Jean-de-la-Ruelle',
      'La Chapelle-Saint-Mesmin',
      'Ingré',
      'Chécy',
      'Saint-Denis-en-Val',
      'Saint-Jean-le-Blanc',
      'Semoy',
      'Ormes',
    ],
  });
  return {
    ...content,
    // Site Pro sur 3 pages (étape 19) : l'accueil (avec le contact), les services et la zone.
    pages: [
      {
        slug: 'services',
        title: 'Nos services',
        description: 'Dépannage, chauffe-eau et salle de bain à Orléans : devis gratuit.',
        sections: ['services'],
      },
      {
        slug: 'zone-intervention',
        title: 'Zone d’intervention',
        description: 'Orléans et les communes voisines, intervention en 1 h.',
        sections: ['zone'],
      },
    ],
    sections: content.sections.map((section) =>
      section.type === 'emergency'
        ? // Section proposée mais pas encore activée, comme dans la maquette AppMonSite.
          { ...section, enabled: false }
        : section.type === 'reviews'
          ? {
              ...section,
              // Tel que l'écrira la synchronisation Google (étape 13).
              googleSummary: {
                rating: 4.9,
                count: 127,
                syncedAt: at('2026-09-26T06:00:00').toISOString(),
              },
              items: [
                { author: 'Hugo B.', text: 'Arrivé en 40 min un dimanche.', rating: 5 },
                { author: 'Emma L.', text: 'Travail propre, prix respecté.', rating: 5 },
                {
                  author: 'Nathalie R.',
                  text: 'Devis clair, chantier tenu dans les délais. Je recommande.',
                  rating: 5,
                },
              ],
            }
          : section,
    ),
  };
}
