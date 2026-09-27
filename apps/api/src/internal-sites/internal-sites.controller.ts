import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import type { SiteRenderResponse } from '@vitrio/shared-types';
import { IsString, MaxLength } from 'class-validator';
import { Public } from '../auth/decorators';
import { InternalSitesService } from './internal-sites.service';
import { InternalTokenGuard } from './internal-token.guard';

export class ByHostQueryDto {
  @IsString()
  @MaxLength(260)
  host!: string;
}

/**
 * API interne du SSR des sites. Sans session (`@Public`), mais réservée au réseau interne et
 * protégée par un jeton : jamais appelée par un navigateur.
 */
@Public()
@Controller('internal/sites')
@UseGuards(InternalTokenGuard)
export class InternalSitesController {
  constructor(private readonly sites: InternalSitesService) {}

  /** Site publié servi pour ce Host (voir InternalSitesService). */
  @Get('by-host')
  byHost(@Query() query: ByHostQueryDto): Promise<SiteRenderResponse> {
    return this.sites.byHost(query.host);
  }
}
