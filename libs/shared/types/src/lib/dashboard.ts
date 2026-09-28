/**
 * Contrats de l'écran Accueil (`GET /sites/:siteId/dashboard`) et de la coquille du
 * dashboard (`GET /sites/:siteId/layout`).
 */
import type { BillingAlert } from './billing';
import type { LeadChannel, TrafficSource } from './enums';
import type { IsoDate, IsoDateTime } from './models';
import type { PlanId } from './plans';

export const DASHBOARD_PERIODS = ['7d', '30d', '3m', '12m'] as const;
export type DashboardPeriod = (typeof DASHBOARD_PERIODS)[number];

/** Nombre de jours couverts par chaque période. */
export const DASHBOARD_PERIOD_DAYS: Readonly<Record<DashboardPeriod, number>> = {
  '7d': 7,
  '30d': 30,
  '3m': 90,
  '12m': 365,
};

/** Chiffre clé : valeur sur la période, valeur sur la période précédente, mini-série. */
export interface KpiValue {
  value: number;
  previous: number;
  /** 8 valeurs réparties sur la période, la plus récente en dernier (mini-barres). */
  series: number[];
}

export interface DashboardKpis {
  /** Demandes reçues. */
  leads: KpiValue;
  /** Clics sur « Appeler ». */
  callClicks: KpiValue;
  visits: KpiValue;
  /** Taux de contact en pourcentage : (formulaires envoyés + clics « Appeler ») / visites × 100. */
  contactRate: KpiValue;
  /** Prospects passés à « Gagné » sur la période. */
  wonLeads: KpiValue;
}

export interface DailyPoint {
  date: IsoDate;
  visits: number;
  leads: number;
}

/** Demande à traiter (statut « Nouveau »), avec de quoi appeler directement. */
export interface PendingLead {
  id: string;
  name: string;
  subject: string;
  phone: string | null;
  isUrgent: boolean;
  channel: LeadChannel;
  trafficSource: TrafficSource | null;
  receivedAt: IsoDateTime;
}

export interface SourceShare {
  source: TrafficSource;
  visits: number;
  /** Part en pourcentage (entier ; la somme fait 100). */
  share: number;
}

export interface TopSearch {
  query: string;
  clicks: number;
  /** Position moyenne dans Google (1 = premier). */
  position: number;
}

/** Entonnoir sur les 3 derniers mois : demandes → rappelés → devis → gagnés. */
export interface Funnel {
  from: IsoDate;
  leads: number;
  contacted: number;
  quoted: number;
  won: number;
}

export interface DashboardAdvice {
  id: string;
  title: string;
  body: string;
  action: Record<string, unknown> | null;
}

export interface DashboardResponse {
  period: DashboardPeriod;
  /** Premier et dernier jour inclus (jours de Paris). */
  from: IsoDate;
  to: IsoDate;
  kpis: DashboardKpis;
  daily: DailyPoint[];
  pending: { total: number; oldestReceivedAt: IsoDateTime | null; items: PendingLead[] };
  sources: SourceShare[];
  searches: TopSearch[];
  funnel: Funnel;
  advice: DashboardAdvice | null;
}

/** Informations de la coquille : badges de navigation, formule, prochain rapport. */
export interface SiteLayoutResponse {
  newLeads: number;
  adviceTodo: number;
  /** Formule effective (`effectivePlan`) : le dashboard en déduit les droits (`hasFeature`). */
  plan: PlanId | null;
  /** Date d'envoi du prochain rapport mensuel (1er du mois suivant). */
  nextReportOn: IsoDate;
  /** Impayé, site en pause ou résiliation demandée : bandeau du tableau de bord. */
  billingAlert: BillingAlert | null;
}
