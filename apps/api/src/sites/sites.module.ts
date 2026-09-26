import { Module } from '@nestjs/common';
import { SiteAccessGuard } from './site-access.guard';
import { SitesController } from './sites.controller';
import { SitesService } from './sites.service';

@Module({
  controllers: [SitesController],
  providers: [SitesService, SiteAccessGuard],
  exports: [SiteAccessGuard],
})
export class SitesModule {}
