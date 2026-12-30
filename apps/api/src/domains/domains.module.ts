import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { QUEUES } from '@weboria/server-queues';
import { AuthModule } from '../auth/auth.module';
import { InternalSitesModule } from '../internal-sites/internal-sites.module';
import { InternalQueryTokenGuard } from '../internal-sites/internal-token.guard';
import { SiteCacheModule } from '../site-cache/site-cache.module';
import { SitesModule } from '../sites/sites.module';
import { DomainsController, InternalDomainsController } from './domains.controller';
import { DomainsService } from './domains.service';

@Module({
  imports: [
    AuthModule,
    SitesModule,
    SiteCacheModule,
    InternalSitesModule,
    BullModule.registerQueue({ name: QUEUES.domains }),
  ],
  controllers: [DomainsController, InternalDomainsController],
  providers: [DomainsService, InternalQueryTokenGuard],
  exports: [DomainsService],
})
export class DomainsModule {}
