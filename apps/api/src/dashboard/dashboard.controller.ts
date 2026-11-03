import { hasFeature } from '@weboria/shared-types';
import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import {
  DASHBOARD_PERIODS,
  type DashboardPeriod,
  type DashboardResponse,
  type SiteLayoutResponse,
} from '@weboria/shared-types';
import { IsIn, IsOptional } from 'class-validator';
import type { RequestSite } from '../common/http/request';
import { CurrentSite, SiteAccessGuard } from '../sites/site-access.guard';
import { DashboardService } from './dashboard.service';

export class DashboardQueryDto {
  @IsOptional()
  @IsIn(DASHBOARD_PERIODS, { message: `Période invalide (${DASHBOARD_PERIODS.join(', ')}).` })
  period: DashboardPeriod = '30d';
}

@Controller('sites/:siteId')
@UseGuards(SiteAccessGuard)
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  /** Écran Accueil : chiffres clés, série quotidienne, demandes à traiter, sources… */
  @Get('dashboard')
  async get(
    @CurrentSite() site: RequestSite,
    @Query() query: DashboardQueryDto,
  ): Promise<DashboardResponse> {
    const dashboard = await this.dashboard.dashboard(site.id, query.period);
    // Droits par formule : ni fiches de prospects, ni conseil, ni recherches Google sans eux.
    return {
      ...dashboard,
      pending: hasFeature(site.plan, 'leads')
        ? dashboard.pending
        : { ...dashboard.pending, items: [] },
      advice: hasFeature(site.plan, 'advice') ? dashboard.advice : null,
      searches: hasFeature(site.plan, 'searchConsole') ? dashboard.searches : [],
    };
  }

  /** Coquille du dashboard : badges, formule, prochain rapport. */
  @Get('layout')
  layout(@CurrentSite() site: RequestSite): Promise<SiteLayoutResponse> {
    return this.dashboard.layout(site.id);
  }
}
