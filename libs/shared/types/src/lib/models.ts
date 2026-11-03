/**
 * Entités telles qu'elles circulent entre l'API et les fronts (JSON).
 * Les dates sont des chaînes ISO 8601, les montants des centimes entiers.
 * Les champs sensibles (hash de mot de passe, jetons, identifiants Stripe internes)
 * n'y figurent jamais.
 */
import type {
  AdviceImpact,
  AdviceStatus,
  AnalyticsEventType,
  BillingInterval,
  CustomerType,
  DeviceType,
  DomainStatus,
  DomainType,
  IntegrationProvider,
  IntegrationStatus,
  InvoiceStatus,
  LeadChannel,
  LeadEventType,
  LeadStatus,
  SiteContentStatus,
  SiteMemberRole,
  SiteStatus,
  SiteStyle,
  SubscriptionStatus,
  TrafficSource,
} from './enums';
import type { PlanId } from './plans';

/** Date et heure ISO 8601 (`2026-09-25T09:15:00.000Z`). */
export type IsoDateTime = string;
/** Jour calendaire ISO 8601 (`2026-09-25`). */
export type IsoDate = string;

export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  emailVerifiedAt: IsoDateTime | null;
  createdAt: IsoDateTime;
}

export interface Site {
  id: string;
  name: string;
  slug: string;
  trade: string;
  style: SiteStyle;
  primaryColor: string;
  status: SiteStatus;
  leadRetentionMonths: number;
  onboardingStep: number;
  publishedContentId: string | null;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
}

export interface SiteMember {
  siteId: string;
  userId: string;
  role: SiteMemberRole;
  createdAt: IsoDateTime;
}

/** `data` est validé par `siteContentSchema` (@weboria/site-schema). */
export interface SiteContentVersion<TData = unknown> {
  id: string;
  siteId: string;
  version: number;
  status: SiteContentStatus;
  schemaVersion: number;
  data: TData;
  primaryColor: string;
  style: SiteStyle;
  revision: number;
  restoredFromVersion: number | null;
  publishedAt: IsoDateTime | null;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
}

export interface Domain {
  id: string;
  siteId: string;
  hostname: string;
  type: DomainType;
  status: DomainStatus;
  isPrimary: boolean;
  managedByWeboria: boolean;
  /** Valeur de l'enregistrement DNS TXT à créer pour prouver la propriété du domaine. */
  verificationToken: string | null;
  verifiedAt: IsoDateTime | null;
  registeredAt: IsoDateTime | null;
  expiresAt: IsoDateTime | null;
  autoRenew: boolean;
}

export interface Lead {
  id: string;
  siteId: string;
  name: string;
  customerType: CustomerType;
  email: string | null;
  phone: string | null;
  city: string | null;
  postalCode: string | null;
  subject: string;
  message: string | null;
  isUrgent: boolean;
  channel: LeadChannel;
  trafficSource: TrafficSource | null;
  searchQuery: string | null;
  landingPath: string | null;
  pagesViewed: string[];
  /** Avec le consentement du visiteur : campagne, visites et première visite avant la demande. */
  campaign: string | null;
  visitCount: number | null;
  firstVisitAt: IsoDateTime | null;
  status: LeadStatus;
  amountCents: number | null;
  nextFollowUpAt: IsoDateTime | null;
  lostReason: string | null;
  note: string | null;
  receivedAt: IsoDateTime;
  firstContactAt: IsoDateTime | null;
  statusChangedAt: IsoDateTime;
  lastActivityAt: IsoDateTime;
}

/** Contenu de `LeadEvent.data` selon le type d'événement. */
export interface LeadEventDataByType {
  LEAD_RECEIVED: Record<string, never>;
  /** `via: 'dashboard'` : lien tel: ouvert depuis la fiche (la durée n'est pas connue). */
  CALL_OUTBOUND: { durationSec?: number; via?: 'dashboard' };
  CALL_INBOUND: { durationSec?: number };
  EMAIL_SENT: { subject?: string; via?: 'dashboard' };
  SMS_SENT: { via?: 'dashboard' };
  QUOTE_SENT: { amountCents?: number };
  QUOTE_VIEWED: Record<string, never>;
  STATUS_CHANGED: { from: LeadStatus; to: LeadStatus };
  NOTE: { text: string };
}

export interface LeadEvent<T extends LeadEventType = LeadEventType> {
  id: string;
  siteId: string;
  leadId: string;
  type: T;
  data: LeadEventDataByType[T] | null;
  authorId: string | null;
  occurredAt: IsoDateTime;
}

/** Type et données d'un événement, en union discriminée sur `type`. */
export type LeadEventPayload = {
  [K in LeadEventType]: { type: K; data: LeadEventDataByType[K] | null };
}[LeadEventType];

/** Union discriminée : tester `event.type` précise le type de `event.data`. */
export type AnyLeadEvent = { [K in LeadEventType]: LeadEvent<K> }[LeadEventType];

/** Événement envoyé par un site client (le serveur ajoute siteId, commune et date). */
export interface AnalyticsEventInput {
  type: AnalyticsEventType;
  path: string;
  trafficSource: TrafficSource;
  device: DeviceType;
  isEntry: boolean;
}

export interface DailyStat {
  siteId: string;
  date: IsoDate;
  visits: number;
  pageViews: number;
  callClicks: number;
  emailClicks: number;
  formSubmits: number;
  leads: number;
  mobileVisits: number;
  desktopVisits: number;
  tabletVisits: number;
  visitsBySource: Partial<Record<TrafficSource, number>>;
  pageViewsByPath: Record<string, number>;
  visitsByCity: Record<string, number>;
}

export interface SearchQueryStat {
  siteId: string;
  date: IsoDate;
  query: string;
  impressions: number;
  clicks: number;
  position: number;
}

export interface Subscription {
  id: string;
  siteId: string;
  plan: PlanId;
  interval: BillingInterval;
  status: SubscriptionStatus;
  currentPeriodStart: IsoDateTime | null;
  currentPeriodEnd: IsoDateTime | null;
  cancelAtPeriodEnd: boolean;
  canceledAt: IsoDateTime | null;
  cardBrand: string | null;
  cardLast4: string | null;
  cardExpMonth: number | null;
  cardExpYear: number | null;
}

export interface Invoice {
  id: string;
  siteId: string;
  number: string | null;
  status: InvoiceStatus;
  currency: string;
  amountExclTaxCents: number;
  taxCents: number;
  amountInclTaxCents: number;
  issuedAt: IsoDateTime;
  paidAt: IsoDateTime | null;
  pdfUrl: string | null;
}

export interface Advice {
  id: string;
  siteId: string;
  reportId: string | null;
  key: string | null;
  title: string;
  body: string;
  expectedEffect: string;
  impact: AdviceImpact;
  status: AdviceStatus;
  action: Record<string, unknown> | null;
  createdAt: IsoDateTime;
  resolvedAt: IsoDateTime | null;
}

export interface MonthlyReport {
  id: string;
  siteId: string;
  month: IsoDate;
  headline: string;
  summary: string;
  highlights: string[];
  metrics: Record<string, number | null>;
  /** Modèle d'IA rédacteur ; `null` : rapport par règles. */
  model: string | null;
  sentAt: IsoDateTime | null;
}

export interface NotificationSettings {
  siteId: string;
  emailOnLead: boolean;
  smsOnUrgentLead: boolean;
  pushOnLead: boolean;
  smsPhone: string | null;
  followUpReminder: boolean;
  followUpDelayMinutes: number;
  weeklyDigest: boolean;
  monthlyReport: boolean;
  adHocAdvice: boolean;
}

/** Vue publique d'une intégration : jamais les jetons. */
export interface Integration {
  id: string;
  siteId: string;
  provider: IntegrationProvider;
  status: IntegrationStatus;
  accountEmail: string | null;
  externalId: string | null;
  lastSyncedAt: IsoDateTime | null;
  lastError: string | null;
}
