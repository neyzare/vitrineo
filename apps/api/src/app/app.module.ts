import { BullModule } from '@nestjs/bullmq';
import { APP_FILTER } from '@nestjs/core';
import { SentryGlobalFilter, SentryModule } from '@sentry/nestjs/setup';
import { httpSerializers, loggerOptions } from '@weboria/server-observability';
import { LoggerModule } from 'nestjs-pino';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { PrismaModule } from '@weboria/server-prisma';
import { DEFAULT_JOB_OPTIONS } from '@weboria/server-queues';
import type Redis from 'ioredis';
import { AdviceModule } from '../advice/advice.module';
import { AnalyticsModule } from '../analytics/analytics.module';
import { AuthModule } from '../auth/auth.module';
import { AppointmentsModule } from '../appointments/appointments.module';
import { CityPagesModule } from '../city-pages/city-pages.module';
import { ContentModule } from '../content/content.module';
import { REDIS, RedisModule } from '../common/redis.module';
import { RedisThrottlerStorage } from '../common/throttler/redis-throttler.storage';
import { type ApiEnv, validateApiEnv } from '../config/env';
import { DashboardModule } from '../dashboard/dashboard.module';
import { DomainsContextModule } from '../domains/domains.context';
import { DomainsModule } from '../domains/domains.module';
import { GdprModule } from '../gdpr/gdpr.module';
import { HealthController } from '../health/health.controller';
import { IntegrationsModule } from '../integrations/integrations.module';
import { InternalSitesModule } from '../internal-sites/internal-sites.module';
import { LeadsModule } from '../leads/leads.module';
import { MediaModule } from '../media/media.module';
import { OnboardingModule } from '../onboarding/onboarding.module';
import { SettingsModule } from '../settings/settings.module';
import { BillingModule } from '../billing/billing.module';
import { StripeModule } from '../billing/stripe.module';
import { SitesModule } from '../sites/sites.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, cache: true, validate: validateApiEnv }),
    SentryModule.forRoot(),
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<ApiEnv, true>) => ({
        pinoHttp: {
          ...loggerOptions({
            service: 'api',
            production: config.get('NODE_ENV', { infer: true }) === 'production',
            level: config.get('LOG_LEVEL', { infer: true }),
          }),
          serializers: httpSerializers,
          // Les sondes de santé (toutes les 10 s) ne remplissent pas les journaux.
          autoLogging: { ignore: (req) => req.url?.startsWith('/api/health') ?? false },
          customLogLevel: (_req, res, error) =>
            error || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
        },
      }),
    }),
    PrismaModule,
    RedisModule,
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<ApiEnv, true>) => ({
        connection: { url: config.get('REDIS_URL', { infer: true }) },
        defaultJobOptions: DEFAULT_JOB_OPTIONS,
      }),
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService, REDIS],
      useFactory: (config: ConfigService<ApiEnv, true>, redis: Redis) => ({
        throttlers: [
          {
            name: 'auth-ip',
            ttl: 60_000,
            limit: config.get('AUTH_RATE_LIMIT_PER_MINUTE', { infer: true }),
          },
        ],
        storage: new RedisThrottlerStorage(redis),
      }),
    }),
    AuthModule,
    SitesModule,
    DashboardModule,
    LeadsModule,
    InternalSitesModule,
    AnalyticsModule,
    IntegrationsModule,
    ContentModule,
    CityPagesModule,
    AppointmentsModule,
    MediaModule,
    OnboardingModule,
    StripeModule,
    BillingModule,
    DomainsContextModule,
    DomainsModule,
    AdviceModule,
    SettingsModule,
    GdprModule,
  ],
  controllers: [HealthController],
  // Erreurs non gérées envoyées à Sentry (même réponse HTTP que le filtre par défaut).
  providers: [{ provide: APP_FILTER, useClass: SentryGlobalFilter }],
})
export class AppModule {}
