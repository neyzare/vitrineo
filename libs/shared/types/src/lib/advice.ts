/**
 * Conseils IA et rapport mensuel (étape 13, maquettes AppConseils et EmailRapport).
 * Les conseils sont rédigés par le worker (rapport mensuel, détection hebdomadaire) ; le
 * dashboard les affiche et l'artisan les marque appliqués ou ignorés.
 */
import type { AdviceImpact, AdviceStatus } from './enums';
import type { IsoDate, IsoDateTime } from './models';

/** Sections qu'un conseil peut proposer d'ajouter (jamais l'en-tête ni les mentions légales). */
export const ADDABLE_SECTIONS = ['services', 'emergency', 'gallery', 'reviews', 'area'] as const;
export type AddableSection = (typeof ADDABLE_SECTIONS)[number];

/** Écrans du dashboard qu'un conseil peut ouvrir. */
export const ADVICE_SCREENS = ['prospects', 'visibilite', 'mon-site'] as const;
export type AdviceScreen = (typeof ADVICE_SCREENS)[number];

/** Action du bouton principal d'un conseil. */
export type AdviceAction =
  | { type: 'ADD_SECTION'; section: AddableSection }
  | { type: 'OPEN_PAGE'; path: string }
  | { type: 'REPLY_REVIEWS' }
  | { type: 'ENABLE_SMS_REMINDER' }
  | { type: 'OPEN_SCREEN'; screen: AdviceScreen };

/** Action lue en base (JSON) : `null` si elle n'a pas la forme attendue. */
export function parseAdviceAction(value: unknown): AdviceAction | null {
  if (!value || typeof value !== 'object') return null;
  const action = value as Record<string, unknown>;
  switch (action['type']) {
    case 'ADD_SECTION':
      return ADDABLE_SECTIONS.includes(action['section'] as AddableSection)
        ? { type: 'ADD_SECTION', section: action['section'] as AddableSection }
        : null;
    case 'OPEN_PAGE':
      return typeof action['path'] === 'string' && action['path'].startsWith('/')
        ? { type: 'OPEN_PAGE', path: action['path'] }
        : null;
    case 'REPLY_REVIEWS':
    case 'ENABLE_SMS_REMINDER':
      return { type: action['type'] };
    case 'OPEN_SCREEN':
      return ADVICE_SCREENS.includes(action['screen'] as AdviceScreen)
        ? { type: 'OPEN_SCREEN', screen: action['screen'] as AdviceScreen }
        : null;
    default:
      return null;
  }
}

export interface AdviceItem {
  id: string;
  title: string;
  body: string;
  /** « Plus d'appels depuis mobile » (affiché après « Effet attendu : »). */
  expectedEffect: string;
  impact: AdviceImpact;
  status: AdviceStatus;
  action: AdviceAction | null;
  /** Rapport mensuel d'origine ; `null` : conseil de la détection hebdomadaire. */
  reportId: string | null;
  createdAt: IsoDateTime;
  resolvedAt: IsoDateTime | null;
}

export interface AdviceListResponse {
  advices: AdviceItem[];
  counts: Record<AdviceStatus, number>;
}

export interface UpdateAdviceRequest {
  status: AdviceStatus;
}

/**
 * Chiffres clés d'un mois, figés dans le rapport. `…Previous` : mois précédent (`null` sans
 * données). Positions Google : 1 = premier résultat.
 */
export interface ReportMetrics {
  leads: number;
  leadsPrevious: number | null;
  callClicks: number;
  callClicksPrevious: number | null;
  visits: number;
  visitsPrevious: number | null;
  averagePosition: number | null;
  averagePositionPrevious: number | null;
  wonLeads: number;
  /** Délai moyen avant le premier rappel, en minutes. */
  averageResponseMinutes: number | null;
}

export interface ReportSummary {
  id: string;
  /** Premier jour du mois couvert. */
  month: IsoDate;
  headline: string;
  summary: string;
  leads: number | null;
  /** Conseils proposés par ce rapport. */
  adviceCount: number;
  sentAt: IsoDateTime | null;
}

export interface ReportsResponse {
  reports: ReportSummary[];
}

export interface ReportDetail extends ReportSummary {
  highlights: string[];
  /** Les rapports anciens n'ont pas tous les chiffres. */
  metrics: Partial<ReportMetrics>;
  advices: AdviceItem[];
}

/** Avis Google sans réponse, avec le brouillon rédigé par l'IA s'il existe. */
export interface ReviewItem {
  id: string;
  authorName: string;
  rating: number;
  comment: string | null;
  publishedAt: IsoDateTime;
  reply: string | null;
  replyDraft: string | null;
  replyDraftedAt: IsoDateTime | null;
}

export interface ReviewsResponse {
  reviews: ReviewItem[];
}
