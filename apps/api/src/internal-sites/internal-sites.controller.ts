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
import type { SiteRenderResponse } from '@vitrio/shared-types';
import { IsString, MaxLength } from 'class-validator';
import { InternalLeadDto, InternalSiteEventDto } from './internal-sites.dto';
import { SiteLeadsService } from './site-leads.service';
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
  constructor(
    private readonly sites: InternalSitesService,
    private readonly leads: SiteLeadsService,
  ) {}

  /** Site publié servi pour ce Host (voir InternalSitesService). */
  @Get('by-host')
  byHost(@Query() query: ByHostQueryDto): Promise<SiteRenderResponse> {
    return this.sites.byHost(query.host);
  }

  /** Demande envoyée par le formulaire d'un site (relayée par le serveur de rendu). */
  @Post('leads')
  @HttpCode(HttpStatus.NO_CONTENT)
  createLead(@Body() body: InternalLeadDto): Promise<void> {
    return this.leads.createLead(body);
  }

  /** Clic sur « Appeler » ou l'e-mail d'un site. */
  @Post('events')
  @HttpCode(HttpStatus.NO_CONTENT)
  recordEvent(@Body() body: InternalSiteEventDto): Promise<void> {
    return this.leads.recordEvent(body);
  }
}
