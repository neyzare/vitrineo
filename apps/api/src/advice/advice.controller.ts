import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ADVICE_STATUSES,
  type AdviceItem,
  type AdviceListResponse,
  type AdviceStatus,
  type ReportDetail,
  type ReportsResponse,
  type ReviewsResponse,
  type UpdateAdviceRequest,
} from '@weboria/shared-types';
import { IsIn } from 'class-validator';
import type { RequestSite } from '../common/http/request';
import { FeatureGuard, RequiresFeature } from '../sites/feature.guard';
import { CurrentSite, SiteAccessGuard, SiteRoles } from '../sites/site-access.guard';
import { AdviceService } from './advice.service';

export class UpdateAdviceDto implements UpdateAdviceRequest {
  @IsIn(ADVICE_STATUSES)
  status!: AdviceStatus;
}

/** Écran Conseils IA : conseils, rapports mensuels, avis Google (formule Pro et plus). */
@Controller('sites/:siteId')
@UseGuards(SiteAccessGuard, FeatureGuard)
@RequiresFeature('advice')
export class AdviceController {
  constructor(private readonly advice: AdviceService) {}

  @Get('advices')
  list(@CurrentSite() site: RequestSite): Promise<AdviceListResponse> {
    return this.advice.list(site.id);
  }

  @Patch('advices/:adviceId')
  update(
    @CurrentSite() site: RequestSite,
    @Param('adviceId', new ParseUUIDPipe()) adviceId: string,
    @Body() body: UpdateAdviceDto,
  ): Promise<AdviceItem> {
    return this.advice.update(site.id, adviceId, body.status);
  }

  @Get('reports')
  reports(@CurrentSite() site: RequestSite): Promise<ReportsResponse> {
    return this.advice.reports(site.id);
  }

  @Get('reports/:reportId')
  report(
    @CurrentSite() site: RequestSite,
    @Param('reportId', new ParseUUIDPipe()) reportId: string,
  ): Promise<ReportDetail> {
    return this.advice.report(site.id, reportId);
  }

  @Get('reviews')
  reviews(@CurrentSite() site: RequestSite): Promise<ReviewsResponse> {
    return this.advice.reviews(site.id);
  }

  /** Rédaction par l'IA (worker) : la page relit l'avis jusqu'à voir le brouillon. */
  @Post('reviews/:reviewId/draft')
  @SiteRoles('OWNER')
  @HttpCode(HttpStatus.ACCEPTED)
  draft(
    @CurrentSite() site: RequestSite,
    @Param('reviewId', new ParseUUIDPipe()) reviewId: string,
  ): Promise<void> {
    return this.advice.draftReviewReply(site.id, reviewId);
  }
}
