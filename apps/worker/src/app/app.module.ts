import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { PrismaModule } from '@vitrio/server-prisma';
import { DEFAULT_JOB_OPTIONS, QUEUES } from '@vitrio/server-queues';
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
import { AuthCleanupTask } from '../maintenance/auth-cleanup.task';
import { MailerService } from '../notifications/mailer.service';
import { NotificationsProcessor } from '../notifications/notifications.processor';
import { PasswordResetService } from '../notifications/password-reset.service';
import { CdnPurger, LoggingCdnPurger } from '../sites/cdn-purger';
import { SiteCachePurgeService, WORKER_REDIS } from '../sites/site-cache-purge.service';
import { SitesProcessor } from '../sites/sites.processor';

// Les autres processeurs (ai, reports) arrivent avec leurs étapes.
// WORKER_REDIS : connexion Redis hors BullMQ (purge du cache des sites, file des statistiques).
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, cache: true, validate: validateWorkerEnv }),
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
    { provide: CdnPurger, useClass: LoggingCdnPurger },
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
  ],
})
export class AppModule {}
