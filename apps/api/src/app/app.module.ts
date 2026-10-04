import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { PrismaModule } from '@vitrio/server-prisma';
import { DEFAULT_JOB_OPTIONS } from '@vitrio/server-queues';
import type Redis from 'ioredis';
import { AdviceModule } from '../advice/advice.module';
import { AnalyticsModule } from '../analytics/analytics.module';
import { AuthModule } from '../auth/auth.module';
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
})
export class AppModule {}
