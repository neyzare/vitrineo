import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { QUEUES } from '@weboria/server-queues';
import { ContentModule } from '../content/content.module';
import { SiteCacheModule } from '../site-cache/site-cache.module';
import { AnalyticsEventQueue } from './analytics-event-queue';
import { InternalSitesController } from './internal-sites.controller';
import { InternalSitesService } from './internal-sites.service';
import { InternalTokenGuard } from './internal-token.guard';
import { SiteRateLimiter } from './rate-limiter';
import { SiteAnalyticsService } from './site-analytics.service';
import { SiteAppointmentsService } from './site-appointments.service';
import { SiteLeadsService } from './site-leads.service';
import { TurnstileService } from './turnstile.service';

@Module({
  imports: [
    SiteCacheModule,
    ContentModule,
    BullModule.registerQueue({ name: QUEUES.notifications }),
  ],
  controllers: [InternalSitesController],
  providers: [
    AnalyticsEventQueue,
    InternalSitesService,
    InternalTokenGuard,
    SiteAnalyticsService,
    SiteAppointmentsService,
    SiteLeadsService,
    SiteRateLimiter,
    TurnstileService,
  ],
  exports: [InternalSitesService],
})
export class InternalSitesModule {}
