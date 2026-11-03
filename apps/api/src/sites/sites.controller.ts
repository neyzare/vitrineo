import { Controller, Get, UseGuards } from '@nestjs/common';
import type { SiteSummary } from '@weboria/shared-types';
import type { RequestSite } from '../common/http/request';
import { CurrentSite, SiteAccessGuard } from './site-access.guard';
import { SitesService } from './sites.service';

@Controller('sites/:siteId')
@UseGuards(SiteAccessGuard)
export class SitesController {
  constructor(private readonly sites: SitesService) {}

  @Get()
  summary(@CurrentSite() site: RequestSite): Promise<SiteSummary> {
    return this.sites.summary(site.id, site.role);
  }
}
