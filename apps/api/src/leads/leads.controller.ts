import { FeatureGuard, RequiresFeature } from '../sites/feature.guard';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  type LeadBoardResponse,
  type LeadDetail,
  type LeadListResponse,
  type LeadSummaryResponse,
  parisDay,
} from '@weboria/shared-types';
import type { Response } from 'express';
import { CurrentUser } from '../auth/decorators';
import type { RequestSite, RequestUser } from '../common/http/request';
import { CurrentSite, SiteAccessGuard, SiteRoles } from '../sites/site-access.guard';
import {
  CreateLeadDto,
  LeadFiltersDto,
  LeadListQueryDto,
  LogLeadContactDto,
  UpdateLeadDto,
} from './leads.dto';
import { LeadsService } from './leads.service';

/** Identifiant de prospect : un format invalide donne 404, comme un prospect d'un autre site. */
const LeadId = () =>
  Param('leadId', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND }));

/**
 * Prospects d'un site. Les routes fixes (`board`, `summary`, `export.csv`) sont déclarées
 * avant `:leadId`, qui les masquerait sinon.
 */
@Controller('sites/:siteId/leads')
@UseGuards(SiteAccessGuard, FeatureGuard)
@RequiresFeature('leads')
export class LeadsController {
  constructor(private readonly leads: LeadsService) {}

  @Get()
  list(
    @CurrentSite() site: RequestSite,
    @Query() query: LeadListQueryDto,
  ): Promise<LeadListResponse> {
    const { page, pageSize, ...filters } = query;
    return this.leads.list(site.id, filters, page, pageSize);
  }

  @Get('board')
  board(
    @CurrentSite() site: RequestSite,
    @Query() query: LeadFiltersDto,
  ): Promise<LeadBoardResponse> {
    return this.leads.board(site.id, { source: query.source, q: query.q });
  }

  @Get('summary')
  summary(
    @CurrentSite() site: RequestSite,
    @Query() query: LeadFiltersDto,
  ): Promise<LeadSummaryResponse> {
    return this.leads.summary(site.id, { source: query.source, q: query.q });
  }

  /** Export de tous les prospects : propriétaire seulement (un collaborateur suit, n'emporte pas). */
  @Get('export.csv')
  @SiteRoles('OWNER')
  async export(
    @CurrentSite() site: RequestSite,
    @Query() query: LeadFiltersDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<string> {
    const csv = await this.leads.exportCsv(site.id, query);
    response.setHeader('Content-Type', 'text/csv; charset=utf-8');
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="prospects-${parisDay(new Date())}.csv"`,
    );
    return csv;
  }

  @Post()
  create(
    @CurrentSite() site: RequestSite,
    @CurrentUser() user: RequestUser,
    @Body() body: CreateLeadDto,
  ): Promise<LeadDetail> {
    return this.leads.create(site.id, user.id, body);
  }

  @Get(':leadId')
  detail(@CurrentSite() site: RequestSite, @LeadId() leadId: string): Promise<LeadDetail> {
    return this.leads.detail(site.id, leadId);
  }

  @Patch(':leadId')
  update(
    @CurrentSite() site: RequestSite,
    @CurrentUser() user: RequestUser,
    @LeadId() leadId: string,
    @Body() body: UpdateLeadDto,
  ): Promise<LeadDetail> {
    if (Object.values(body).every((value) => value === undefined)) {
      throw new BadRequestException('Aucune modification à enregistrer.');
    }
    return this.leads.update(site.id, user.id, leadId, body);
  }

  @Post(':leadId/contacts')
  @HttpCode(HttpStatus.NO_CONTENT)
  logContact(
    @CurrentSite() site: RequestSite,
    @CurrentUser() user: RequestUser,
    @LeadId() leadId: string,
    @Body() body: LogLeadContactDto,
  ): Promise<void> {
    return this.leads.logContact(site.id, user.id, leadId, body.channel);
  }

  /** Suppression définitive (RGPD) : propriétaire seulement. */
  @Delete(':leadId')
  @SiteRoles('OWNER')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@CurrentSite() site: RequestSite, @LeadId() leadId: string): Promise<void> {
    return this.leads.remove(site.id, leadId);
  }
}
