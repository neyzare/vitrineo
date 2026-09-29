import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import type { SiteHostResponse, SiteRenderResponse } from '@vitrio/shared-types';
import { IsString, MaxLength } from 'class-validator';
import { Public } from '../auth/decorators';
import { InternalCollectDto, InternalLeadDto } from './internal-sites.dto';
import { InternalSitesService } from './internal-sites.service';
import { InternalTokenGuard } from './internal-token.guard';
import { SiteAnalyticsService } from './site-analytics.service';
import { SiteLeadsService } from './site-leads.service';

export class ByHostQueryDto {
  @IsString()
  @MaxLength(260)
  host!: string;
}

export class PreviewQueryDto {
  @IsString()
  @MaxLength(300)
  token!: string;
}

/**
 * API interne du SSR des sites. Sans session (`@Public`), mais réservée au réseau interne et
 * protégée par un jeton : jamais appelée par un navigateur.
 */
@Public()
@Controller('internal/sites')
@UseGuards(InternalTokenGuard)
export class InternalSitesController {
  constructor(
    private readonly sites: InternalSitesService,
    private readonly leads: SiteLeadsService,
    private readonly analytics: SiteAnalyticsService,
  ) {}

  /** Site publié servi pour ce Host (voir InternalSitesService). */
  @Get('by-host')
  byHost(@Query() query: ByHostQueryDto): Promise<SiteHostResponse> {
    return this.sites.hostResponse(query.host);
  }

  /** Aperçu du brouillon d'un site (lien signé de l'éditeur), jamais mis en cache. */
  @Get('preview')
  preview(@Query() query: PreviewQueryDto): Promise<SiteRenderResponse> {
    return this.sites.preview(query.token);
  }

  /** Demande envoyée par le formulaire d'un site (relayée par le serveur de rendu). */
  @Post('leads')
  @HttpCode(HttpStatus.NO_CONTENT)
  createLead(@Body() body: InternalLeadDto): Promise<void> {
    return this.leads.createLead(body);
  }

  /**
   * Statistique d'un site (page vue, clic, temps passé), relayée depuis `/collect` sur le
   * domaine du site. Toujours 204 : ce qui est refusé est ignoré en silence.
   */
  @Post('collect')
  @HttpCode(HttpStatus.NO_CONTENT)
  collect(@Body() body: InternalCollectDto): Promise<void> {
    return this.analytics.collect(body);
  }
}
