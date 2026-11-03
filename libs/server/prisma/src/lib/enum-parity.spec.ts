import * as shared from '@weboria/shared-types';
import * as prisma from '../generated/enums';

/**
 * Les enums de libs/shared/types sont écrits à la main pour rester sans dépendance à
 * Prisma côté front. Ce test garantit qu'ils restent identiques au schéma.
 */
const PAIRS: [name: string, prismaEnum: Record<string, string>, sharedValues: readonly string[]][] =
  [
    ['SiteStatus', prisma.SiteStatus, shared.SITE_STATUSES],
    ['SiteStyle', prisma.SiteStyle, shared.SITE_STYLES],
    ['SiteFont', prisma.SiteFont, shared.SITE_FONTS],
    ['SuspensionReason', prisma.SuspensionReason, shared.SUSPENSION_REASONS],
    ['AiGenerationStatus', prisma.AiGenerationStatus, shared.AI_GENERATION_STATUSES],
    ['SiteMemberRole', prisma.SiteMemberRole, shared.SITE_MEMBER_ROLES],
    ['SiteContentStatus', prisma.SiteContentStatus, shared.SITE_CONTENT_STATUSES],
    ['MediaStatus', prisma.MediaStatus, shared.MEDIA_STATUSES],
    ['DomainType', prisma.DomainType, shared.DOMAIN_TYPES],
    ['DomainStatus', prisma.DomainStatus, shared.DOMAIN_STATUSES],
    ['LeadStatus', prisma.LeadStatus, shared.LEAD_STATUSES],
    ['LeadChannel', prisma.LeadChannel, shared.LEAD_CHANNELS],
    ['AppointmentStatus', prisma.AppointmentStatus, shared.APPOINTMENT_STATUSES],
    ['AppointmentCanceller', prisma.AppointmentCanceller, shared.APPOINTMENT_CANCELLERS],
    ['TrafficSource', prisma.TrafficSource, shared.TRAFFIC_SOURCES],
    ['CustomerType', prisma.CustomerType, shared.CUSTOMER_TYPES],
    ['LeadEventType', prisma.LeadEventType, shared.LEAD_EVENT_TYPES],
    ['AnalyticsEventType', prisma.AnalyticsEventType, shared.ANALYTICS_EVENT_TYPES],
    ['DeviceType', prisma.DeviceType, shared.DEVICE_TYPES],
    ['Plan', prisma.Plan, shared.PLAN_IDS],
    ['BillingInterval', prisma.BillingInterval, shared.BILLING_INTERVALS],
    ['SubscriptionStatus', prisma.SubscriptionStatus, shared.SUBSCRIPTION_STATUSES],
    ['InvoiceStatus', prisma.InvoiceStatus, shared.INVOICE_STATUSES],
    ['AdviceStatus', prisma.AdviceStatus, shared.ADVICE_STATUSES],
    ['DataExportStatus', prisma.DataExportStatus, shared.DATA_EXPORT_STATUSES],
    ['AdviceImpact', prisma.AdviceImpact, shared.ADVICE_IMPACTS],
    ['IntegrationProvider', prisma.IntegrationProvider, shared.INTEGRATION_PROVIDERS],
    ['IntegrationStatus', prisma.IntegrationStatus, shared.INTEGRATION_STATUSES],
  ];

/** Enums internes au serveur, jamais exposés au front. */
const SERVER_ONLY = ['VerificationTokenPurpose'];

describe('parité des enums Prisma et libs/shared/types', () => {
  it.each(PAIRS)('%s a les mêmes valeurs des deux côtés', (_name, prismaEnum, sharedValues) => {
    expect([...sharedValues].sort()).toEqual(Object.values(prismaEnum).sort());
  });

  it('couvre tous les enums du schéma', () => {
    const covered = new Set([...PAIRS.map(([name]) => name), ...SERVER_ONLY]);
    const missing = Object.keys(prisma).filter((name) => !covered.has(name));
    expect(missing).toEqual([]);
  });
});
