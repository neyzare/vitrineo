import { Module } from '@nestjs/common';
import { SiteCacheModule } from '../site-cache/site-cache.module';
import { InternalSitesController } from './internal-sites.controller';
import { InternalSitesService } from './internal-sites.service';
import { InternalTokenGuard } from './internal-token.guard';

@Module({
  imports: [SiteCacheModule],
  controllers: [InternalSitesController],
  providers: [InternalSitesService, InternalTokenGuard],
})
export class InternalSitesModule {}
