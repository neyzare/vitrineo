import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import {
  DASHBOARD_PERIODS,
  type DashboardPeriod,
  type DashboardResponse,
  type SiteLayoutResponse,
} from '@vitrio/shared-types';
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
  get(
    @CurrentSite() site: RequestSite,
    @Query() query: DashboardQueryDto,
  ): Promise<DashboardResponse> {
    return this.dashboard.dashboard(site.id, query.period);
  }

  /** Coquille du dashboard : badges, formule, prochain rapport. */
  @Get('layout')
  layout(@CurrentSite() site: RequestSite): Promise<SiteLayoutResponse> {
    return this.dashboard.layout(site.id);
  }
}
