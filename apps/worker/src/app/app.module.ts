import { createStripeClient } from '@vitrio/server-stripe';
import { BillingMailService } from '../billing/billing-mail.service';
import { BillingProcessor } from '../billing/billing.processor';
import { InternalApiClient } from '../billing/internal-api.client';
import { StripeSyncService, WORKER_STRIPE } from '../billing/stripe-sync.service';
import { AiCopyService } from '../ai/ai-copy.service';
import { CityPagesService } from '../ai/city-pages.service';
import { AiProcessor } from '../ai/ai.processor';
import { ClaudeCopyWriter, CopyWriter, UnconfiguredCopyWriter } from '../ai/copy-writer';
import { BullModule } from '@nestjs/bullmq';
import { SentryModule } from '@sentry/nestjs/setup';
import { loggerOptions } from '@vitrio/server-observability';
import { LoggerModule } from 'nestjs-pino';
import { HealthService } from '../health/health.service';
import { createDomainServices, ingressFrom } from '@vitrio/server-domains';
import {
  DomainSyncService,
  WORKER_DOMAINS,
  type WorkerDomains,
} from '../domains/domain-sync.service';
import { DomainsProcessor } from '../domains/domains.processor';
import { AdviceDetectionService } from '../reports/advice-detection.service';
import { MonthlyReportService, WORKER_BILLING_ENABLED } from '../reports/monthly-report.service';
import { ReportMailService } from '../reports/report-mail.service';
import { ReportsProcessor } from '../reports/reports.processor';
import { ReviewReplyService } from '../reports/review-reply.service';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { PrismaModule } from '@vitrio/server-prisma';
import { DEFAULT_JOB_OPTIONS, QUEUES } from '@vitrio/server-queues';
import { createS3Client, storageConfigFrom } from '@vitrio/server-storage';
import Redis from 'ioredis';
import { AnalyticsProcessor } from '../analytics/analytics.processor';
import { DailyStatsService } from '../analytics/daily-stats.service';
import { EventWriterService } from '../analytics/event-writer.service';
import { PartitionsService } from '../analytics/partitions.service';
import { validateWorkerEnv, type WorkerEnv } from '../config/env';
import { GoogleSyncProcessor } from '../google/google-sync.processor';
import { SearchConsoleSyncService } from '../google/search-console-sync.service';
import { LeadNotificationsService } from '../leads/lead-notifications.service';
import { BrevoSmsSender, LoggingSmsSender, SmsSender } from '../leads/sms-sender';
import { WeeklyDigestService } from '../digest/weekly-digest.service';
import { AuthCleanupTask } from '../maintenance/auth-cleanup.task';
import { DataExportService } from '../privacy/data-export.service';
import { PrivacyMaintenanceService } from '../privacy/privacy-maintenance.service';
import { PrivacyProcessor } from '../privacy/privacy.processor';
import { SiteDeletionService } from '../privacy/site-deletion.service';
import { SiteInvitationService } from '../privacy/site-invitation.service';
import { MailerService } from '../notifications/mailer.service';
import { NotificationsProcessor } from '../notifications/notifications.processor';
import { PasswordResetService } from '../notifications/password-reset.service';
import { MediaProcessingService, WORKER_STORAGE } from '../media/media-processing.service';
import { MediaProcessor } from '../media/media.processor';
import { CdnPurger, CloudflareCdnPurger, LoggingCdnPurger } from '../sites/cdn-purger';
import { SiteCachePurgeService, WORKER_REDIS } from '../sites/site-cache-purge.service';
import { SitesProcessor } from '../sites/sites.processor';

// Les autres processeurs (ai, reports) arrivent avec leurs étapes.
// WORKER_REDIS : connexion Redis hors BullMQ (purge du cache des sites, file des statistiques).
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, cache: true, validate: validateWorkerEnv }),
    SentryModule.forRoot(),
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<WorkerEnv, true>) => ({
        pinoHttp: loggerOptions({
          service: 'worker',
          production: config.get('NODE_ENV', { infer: true }) === 'production',
          level: config.get('LOG_LEVEL', { infer: true }),
        }),
      }),
    }),
    PrismaModule,
    ScheduleModule.forRoot(),
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<WorkerEnv, true>) => ({
        connection: { url: config.get('REDIS_URL', { infer: true }) },
        // Jobs ajoutés par le worker (relances) : mêmes tentatives et nettoyage que l'API.
        defaultJobOptions: DEFAULT_JOB_OPTIONS,
      }),
    }),
    BullModule.registerQueue(
      { name: QUEUES.notifications },
      { name: QUEUES.sites },
      { name: QUEUES.analytics },
      { name: QUEUES.googleSync },
      { name: QUEUES.media },
      { name: QUEUES.ai },
      { name: QUEUES.billing },
      { name: QUEUES.domains },
      { name: QUEUES.reports },
      { name: QUEUES.privacy },
    ),
  ],
  providers: [
    MailerService,
    PasswordResetService,
    NotificationsProcessor,
    AuthCleanupTask,
    {
      provide: WORKER_REDIS,
      inject: [ConfigService],
      useFactory: (config: ConfigService<WorkerEnv, true>) =>
        new Redis(config.get('REDIS_URL', { infer: true }), { maxRetriesPerRequest: 3 }),
    },
    {
      // Cloudflare devant les sous-domaines ; sinon purge journalisée (local, préproduction).
      provide: CdnPurger,
      inject: [ConfigService],
      useFactory: (config: ConfigService<WorkerEnv, true>) =>
        config.get('CDN_PROVIDER', { infer: true }) === 'cloudflare'
          ? new CloudflareCdnPurger(
              config.get('CLOUDFLARE_API_TOKEN', { infer: true }) ?? '',
              config.get('CLOUDFLARE_ZONE_ID', { infer: true }) ?? '',
              config.get('CDN_ZONE_DOMAIN', { infer: true }) ?? '',
            )
          : new LoggingCdnPurger(),
    },
    {
      // Brevo si la clé est fournie ; sinon SMS simulés dans les journaux (local).
      provide: SmsSender,
      inject: [ConfigService],
      useFactory: (config: ConfigService<WorkerEnv, true>) =>
        config.get('BREVO_API_KEY', { infer: true })
          ? new BrevoSmsSender(config)
          : new LoggingSmsSender(),
    },
    LeadNotificationsService,
    SiteCachePurgeService,
    SitesProcessor,
    PartitionsService,
    EventWriterService,
    DailyStatsService,
    AnalyticsProcessor,
    SearchConsoleSyncService,
    GoogleSyncProcessor,
    {
      // Stockage des photos ; `null` sans configuration S3 (les photos restent en attente).
      provide: WORKER_STORAGE,
      inject: [ConfigService],
      useFactory: (config: ConfigService<WorkerEnv, true>) => {
        const storage = storageConfigFrom({
          S3_ENDPOINT: config.get('S3_ENDPOINT', { infer: true }),
          S3_REGION: config.get('S3_REGION', { infer: true }),
          S3_BUCKET: config.get('S3_BUCKET', { infer: true }),
          S3_ACCESS_KEY_ID: config.get('S3_ACCESS_KEY_ID', { infer: true }),
          S3_SECRET_ACCESS_KEY: config.get('S3_SECRET_ACCESS_KEY', { infer: true }),
          S3_FORCE_PATH_STYLE: config.get('S3_FORCE_PATH_STYLE', { infer: true }),
          S3_PUBLIC_URL: config.get('S3_PUBLIC_URL', { infer: true }),
        });
        return storage ? { config: storage, s3: createS3Client(storage) } : null;
      },
    },
    MediaProcessingService,
    MediaProcessor,
    {
      // Registrar (bac à sable ou OVHcloud) et vérification DNS (simulée ou publique).
      provide: WORKER_DOMAINS,
      inject: [ConfigService],
      useFactory: (config: ConfigService<WorkerEnv, true>): WorkerDomains => {
        const env = {
          DOMAINS_REGISTRAR: config.get('DOMAINS_REGISTRAR', { infer: true }),
          OVH_ENDPOINT: config.get('OVH_ENDPOINT', { infer: true }),
          OVH_APP_KEY: config.get('OVH_APP_KEY', { infer: true }),
          OVH_APP_SECRET: config.get('OVH_APP_SECRET', { infer: true }),
          OVH_CONSUMER_KEY: config.get('OVH_CONSUMER_KEY', { infer: true }),
          DOMAIN_PRICE_CAP_CENTS: config.get('DOMAIN_PRICE_CAP_CENTS', { infer: true }),
          DOMAIN_TLDS: config.get('DOMAIN_TLDS', { infer: true }),
          SITES_INGRESS_IPV4: config.get('SITES_INGRESS_IPV4', { infer: true }),
          SITES_INGRESS_IPV6: config.get('SITES_INGRESS_IPV6', { infer: true }),
          SITES_CNAME_TARGET: config.get('SITES_CNAME_TARGET', { infer: true }),
        };
        return {
          ...createDomainServices(env),
          ingress: ingressFrom(env),
          priceCapCents: env.DOMAIN_PRICE_CAP_CENTS,
          billingEnabled: !!config.get('STRIPE_SECRET_KEY', { infer: true }),
        };
      },
    },
    DomainSyncService,
    DomainsProcessor,
    {
      // Droits par formule : seulement l'abonnement quand Stripe est configuré (`sitePlan`).
      provide: WORKER_BILLING_ENABLED,
      inject: [ConfigService],
      useFactory: (config: ConfigService<WorkerEnv, true>) =>
        !!config.get('STRIPE_SECRET_KEY', { infer: true }),
    },
    MonthlyReportService,
    ReportMailService,
    AdviceDetectionService,
    ReviewReplyService,
    ReportsProcessor,
    {
      // API Claude si la clé est fournie ; sinon aucune rédaction (textes par défaut).
      provide: CopyWriter,
      inject: [ConfigService],
      useFactory: (config: ConfigService<WorkerEnv, true>) => {
        const apiKey = config.get('ANTHROPIC_API_KEY', { infer: true });
        if (!apiKey) return new UnconfiguredCopyWriter();
        return new ClaudeCopyWriter(apiKey, {
          model: config.get('ANTHROPIC_MODEL', { infer: true }),
          taskModels: {
            site: config.get('AI_MODEL_SITE', { infer: true }),
            siteReview: config.get('AI_MODEL_SITE_REVIEW', { infer: true }),
            cityPages: config.get('AI_MODEL_CITY_PAGES', { infer: true }),
            report: config.get('AI_MODEL_REPORT', { infer: true }),
            reviewReply: config.get('AI_MODEL_REVIEW_REPLY', { infer: true }),
          },
          fallbackModel: config.get('AI_FALLBACK_MODEL', { infer: true }),
          effort: config.get('AI_EFFORT', { infer: true }),
          fallbackPrice: {
            input: config.get('AI_PRICE_INPUT_USD_PER_MTOK', { infer: true }),
            output: config.get('AI_PRICE_OUTPUT_USD_PER_MTOK', { infer: true }),
          },
        });
      },
    },
    AiCopyService,
    CityPagesService,
    AiProcessor,
    {
      // Stripe si la clé est fournie ; sinon les événements restent en attente (journal).
      provide: WORKER_STRIPE,
      inject: [ConfigService],
      useFactory: (config: ConfigService<WorkerEnv, true>) => {
        const key = config.get('STRIPE_SECRET_KEY', { infer: true });
        return key ? createStripeClient(key) : null;
      },
    },
    InternalApiClient,
    StripeSyncService,
    BillingMailService,
    BillingProcessor,
    SiteInvitationService,
    WeeklyDigestService,
    DataExportService,
    SiteDeletionService,
    PrivacyMaintenanceService,
    PrivacyProcessor,
    HealthService,
  ],
})
export class AppModule {}
