/**
 * Contrats de l'écran Prospects (`/sites/:siteId/leads`) : liste, tableau kanban, résumé,
 * fiche, création et mise à jour.
 */
import type { CustomerType, LeadChannel, LeadStatus, TrafficSource } from './enums';
import type { IsoDateTime, Lead, LeadEventPayload } from './models';

/** Prospects par page de la liste : par défaut, et au plus. */
export const LEADS_PAGE_SIZE = 20;
export const LEADS_MAX_PAGE_SIZE = 100;
/** Au-delà, le décalage (`skip`) coûterait trop cher en base. */
export const LEADS_MAX_PAGE = 10_000;
/** Cartes renvoyées au plus par colonne du kanban ; les autres sont comptées. */
export const LEADS_BOARD_COLUMN_LIMIT = 30;

/** Limites de saisie, communes aux validations du front et de l'API. */
export const LEAD_LIMITS = {
  name: 120,
  subject: 160,
  message: 4000,
  email: 254,
  phone: 30,
  city: 80,
  postalCode: 10,
  note: 4000,
  lostReason: 200,
  search: 100,
  /** 10 millions d'euros, en centimes. */
  amountCents: 1_000_000_000,
} as const;

/** Filtres communs à la liste, au kanban, aux compteurs et à l'export. */
export interface LeadFilters {
  status?: LeadStatus;
  source?: TrafficSource;
  /** Recherche sur le nom, la demande, le téléphone, l'e-mail et la ville. */
  q?: string;
}

/** Prospect tel qu'affiché dans une liste ou une carte du kanban. */
export interface LeadListItem {
  id: string;
  name: string;
  subject: string;
  phone: string | null;
  city: string | null;
  isUrgent: boolean;
  channel: LeadChannel;
  trafficSource: TrafficSource | null;
  status: LeadStatus;
  amountCents: number | null;
  nextFollowUpAt: IsoDateTime | null;
  lostReason: string | null;
  receivedAt: IsoDateTime;
  statusChangedAt: IsoDateTime;
  /** Nombre d'ouvertures du devis (événements QUOTE_VIEWED). */
  quoteViews: number;
}

export interface LeadListResponse {
  items: LeadListItem[];
  total: number;
  page: number;
  pageSize: number;
}

export interface LeadBoardColumn {
  status: LeadStatus;
  /** Nombre total de prospects de la colonne (filtres appliqués). */
  total: number;
  items: LeadListItem[];
}

export interface LeadBoardResponse {
  columns: LeadBoardColumn[];
}

/** Indicateurs du haut de l'écran, calculés sur tous les prospects du site. */
export interface LeadStats {
  /** Somme des devis envoyés en attente de réponse. */
  openQuotesCents: number;
  /** Prospects gagnés / prospects reçus, en pourcentage (0 à 100). */
  conversionRate: number;
  /** Délai moyen entre la demande et le premier contact, sur 90 jours (null sans données). */
  averageCallbackMinutes: number | null;
  /** Montants gagnés depuis le 1er du mois (heure de Paris). */
  wonThisMonthCents: number;
}

export type LeadStatusCounts = Record<LeadStatus, number> & { ALL: number };

export interface LeadSummaryResponse {
  /** Compteurs des onglets de statut (recherche et source appliquées). */
  counts: LeadStatusCounts;
  stats: LeadStats;
}

export type LeadEventView = LeadEventPayload & {
  id: string;
  occurredAt: IsoDateTime;
  /** Prénom et nom de l'auteur, pour une action faite depuis le dashboard. */
  authorName: string | null;
};

/** Fiche complète : le prospect, son historique (le plus récent d'abord) et les ouvertures du devis. */
export interface LeadDetail extends Omit<Lead, 'siteId'> {
  events: LeadEventView[];
  quoteViews: { count: number; lastAt: IsoDateTime | null };
  /** Durée de conservation des prospects du site (RGPD), en mois. */
  retentionMonths: number;
}

/** Ajout manuel d'un prospect (appel reçu, bouche-à-oreille). */
export interface CreateLeadRequest {
  name: string;
  subject: string;
  customerType?: CustomerType;
  phone?: string;
  email?: string;
  city?: string;
  postalCode?: string;
  message?: string;
  isUrgent?: boolean;
  status?: LeadStatus;
}

/** Mise à jour partielle ; `null` efface le champ. */
export interface UpdateLeadRequest {
  status?: LeadStatus;
  amountCents?: number | null;
  nextFollowUpAt?: IsoDateTime | null;
  note?: string | null;
  lostReason?: string | null;
}

/** Prise de contact depuis la fiche (lien tel:, mailto: ou sms:). */
export const LEAD_CONTACT_CHANNELS = ['CALL', 'EMAIL', 'SMS'] as const;
export type LeadContactChannel = (typeof LEAD_CONTACT_CHANNELS)[number];

export interface LogLeadContactRequest {
  channel: LeadContactChannel;
}
