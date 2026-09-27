import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import type { VisibilityResponse } from '@vitrio/shared-types';
import type { RequestSite } from '../common/http/request';
import { DashboardQueryDto } from '../dashboard/dashboard.controller';
import { CurrentSite, SiteAccessGuard } from '../sites/site-access.guard';
import { VisibilityService } from './visibility.service';

@Controller('sites/:siteId')
@UseGuards(SiteAccessGuard)
export class VisibilityController {
  constructor(private readonly visibility: VisibilityService) {}

  /** Écran Visibilité : Google, audience, appareils, pages, communes, recherches. */
  @Get('visibility')
  get(
    @CurrentSite() site: RequestSite,
    @Query() query: DashboardQueryDto,
  ): Promise<VisibilityResponse> {
    return this.visibility.visibility(site.id, query.period);
  }
}
