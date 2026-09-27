import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { QUEUES } from '@vitrio/server-queues';
import { SiteCacheModule } from '../site-cache/site-cache.module';
import { InternalSitesController } from './internal-sites.controller';
import { InternalSitesService } from './internal-sites.service';
import { InternalTokenGuard } from './internal-token.guard';
import { SiteRateLimiter } from './rate-limiter';
import { SiteLeadsService } from './site-leads.service';
import { TurnstileService } from './turnstile.service';

@Module({
  imports: [SiteCacheModule, BullModule.registerQueue({ name: QUEUES.notifications })],
  controllers: [InternalSitesController],
  providers: [
    InternalSitesService,
    InternalTokenGuard,
    SiteLeadsService,
    SiteRateLimiter,
    TurnstileService,
  ],
})
export class InternalSitesModule {}
