/**
 * Énumérations du modèle de données, partagées front/back.
 * Miroir des enums de prisma/schema.prisma : le test de parité dans
 * libs/server/prisma échoue si les deux divergent.
 */

export const SITE_STATUSES = ['ONBOARDING', 'ACTIVE', 'SUSPENDED', 'CLOSED'] as const;
export type SiteStatus = (typeof SITE_STATUSES)[number];

/**
 * Styles des sites (identité visuelle, apps/sites/src/styles.css). Les trois premiers sont
 * ceux d'avant les modèles par formule (étape 25) : toujours rendus, plus proposés.
 */
export const SITE_STYLES = [
  'MODERN',
  'CLASSIC',
  'WARM',
  'SOCLE',
  'ECLAT',
  'CLAIR',
  'EDITORIAL',
  'NOIR',
  'BISTROT',
  'PRESTIGE',
  'GALERIE',
  'HORIZON',
] as const;
export type SiteStyle = (typeof SITE_STYLES)[number];

/** Typographie du site (paire de polices auto-hébergées par apps/sites). */
export const SITE_FONTS = [
  'MODERN',
  'ELEGANT',
  'ROUNDED',
  'CONDENSED',
  'EDITORIAL',
  'GROTESK',
  'LUXE',
  'DISPLAY',
] as const;
export type SiteFont = (typeof SITE_FONTS)[number];

export const AI_GENERATION_STATUSES = ['QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED'] as const;
export type AiGenerationStatus = (typeof AI_GENERATION_STATUSES)[number];

export const SITE_MEMBER_ROLES = ['OWNER', 'EDITOR'] as const;
export type SiteMemberRole = (typeof SITE_MEMBER_ROLES)[number];

export const SITE_CONTENT_STATUSES = ['DRAFT', 'PUBLISHED', 'ARCHIVED'] as const;
export type SiteContentStatus = (typeof SITE_CONTENT_STATUSES)[number];

export const MEDIA_STATUSES = ['UPLOADING', 'PROCESSING', 'READY', 'FAILED'] as const;
export type MediaStatus = (typeof MEDIA_STATUSES)[number];

export const DOMAIN_TYPES = ['SUBDOMAIN', 'CUSTOM'] as const;
export type DomainType = (typeof DOMAIN_TYPES)[number];

export const DOMAIN_STATUSES = [
  'REGISTERING',
  'PENDING_VERIFICATION',
  'VERIFIED',
  'ACTIVE',
  'FAILED',
  'EXPIRED',
] as const;
export type DomainStatus = (typeof DOMAIN_STATUSES)[number];

export const LEAD_STATUSES = ['NEW', 'TO_CALL', 'QUOTE_SENT', 'WON', 'LOST'] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const LEAD_CHANNELS = [
  'QUOTE_FORM',
  'CONTACT_FORM',
  'APPOINTMENT',
  'PHONE_CALL',
  'MISSED_CALL',
  'MANUAL',
] as const;
export type LeadChannel = (typeof LEAD_CHANNELS)[number];

export const APPOINTMENT_STATUSES = ['CONFIRMED', 'CANCELLED'] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

export const APPOINTMENT_CANCELLERS = ['CUSTOMER', 'OWNER'] as const;
export type AppointmentCanceller = (typeof APPOINTMENT_CANCELLERS)[number];

export const TRAFFIC_SOURCES = [
  'GOOGLE_SEARCH',
  'GOOGLE_MAPS',
  'DIRECT',
  'SOCIAL',
  'OTHER',
] as const;
export type TrafficSource = (typeof TRAFFIC_SOURCES)[number];

export const CUSTOMER_TYPES = ['INDIVIDUAL', 'BUSINESS'] as const;
export type CustomerType = (typeof CUSTOMER_TYPES)[number];

export const LEAD_EVENT_TYPES = [
  'LEAD_RECEIVED',
  'CALL_OUTBOUND',
  'CALL_INBOUND',
  'EMAIL_SENT',
  'SMS_SENT',
  'QUOTE_SENT',
  'QUOTE_VIEWED',
  'STATUS_CHANGED',
  'NOTE',
] as const;
export type LeadEventType = (typeof LEAD_EVENT_TYPES)[number];

export const ANALYTICS_EVENT_TYPES = [
  'PAGE_VIEW',
  'CALL_CLICK',
  'EMAIL_CLICK',
  'FORM_SUBMIT',
  'ENGAGEMENT',
  'FORM_START',
  'CONSENT_ACCEPT',
  'CONSENT_REFUSE',
] as const;
export type AnalyticsEventType = (typeof ANALYTICS_EVENT_TYPES)[number];

export const DEVICE_TYPES = ['MOBILE', 'DESKTOP', 'TABLET'] as const;
export type DeviceType = (typeof DEVICE_TYPES)[number];

export const BILLING_INTERVALS = ['MONTH', 'YEAR'] as const;
export type BillingInterval = (typeof BILLING_INTERVALS)[number];

export const SUBSCRIPTION_STATUSES = [
  'TRIALING',
  'ACTIVE',
  'PAST_DUE',
  'UNPAID',
  'INCOMPLETE_EXPIRED',
  'PAUSED',
  'CANCELED',
  'INCOMPLETE',
] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

/** Motif de la mise en pause d'un site : seul un paiement réactive un site mis en pause pour impayé. */
export const SUSPENSION_REASONS = ['UNPAID', 'CANCELED'] as const;
export type SuspensionReason = (typeof SUSPENSION_REASONS)[number];

export const INVOICE_STATUSES = ['DRAFT', 'OPEN', 'PAID', 'VOID', 'UNCOLLECTIBLE'] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export const ADVICE_STATUSES = ['TODO', 'APPLIED', 'IGNORED'] as const;
export type AdviceStatus = (typeof ADVICE_STATUSES)[number];

export const DATA_EXPORT_STATUSES = ['PENDING', 'READY', 'FAILED', 'EXPIRED'] as const;
export type DataExportStatus = (typeof DATA_EXPORT_STATUSES)[number];

export const ADVICE_IMPACTS = ['LOW', 'MEDIUM', 'HIGH'] as const;
export type AdviceImpact = (typeof ADVICE_IMPACTS)[number];

export const INTEGRATION_PROVIDERS = ['GOOGLE_SEARCH_CONSOLE', 'GOOGLE_BUSINESS_PROFILE'] as const;
export type IntegrationProvider = (typeof INTEGRATION_PROVIDERS)[number];

export const INTEGRATION_STATUSES = ['CONNECTED', 'ERROR', 'REVOKED'] as const;
export type IntegrationStatus = (typeof INTEGRATION_STATUSES)[number];
