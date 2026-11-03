import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import type { CityPage } from '@weboria/site-schema';
import type { CityPagesGenerationResponse } from '@weboria/shared-types';
import type { RequestSite } from '../common/http/request';
import { FeatureGuard, RequiresFeature } from '../sites/feature.guard';
import { CurrentSite, SiteAccessGuard } from '../sites/site-access.guard';
import { CityPagesGenerationDto } from './city-pages.dto';
import { CityPagesService } from './city-pages.service';

/** Pages par ville (Premium) : rédaction par l'IA, suivie par l'éditeur. */
@Controller('sites/:siteId/city-pages')
@UseGuards(SiteAccessGuard, FeatureGuard)
@RequiresFeature('cityPages')
export class CityPagesController {
  constructor(private readonly cityPages: CityPagesService) {}

  @Post('generation')
  request(
    @CurrentSite() site: RequestSite,
    @Body() body: CityPagesGenerationDto,
  ): Promise<CityPagesGenerationResponse<CityPage>> {
    return this.cityPages.request(site.id, body.cities);
  }

  @Get('generation/:id')
  generation(
    @CurrentSite() site: RequestSite,
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND })) id: string,
  ): Promise<CityPagesGenerationResponse<CityPage>> {
    return this.cityPages.generation(site.id, id);
  }
}
