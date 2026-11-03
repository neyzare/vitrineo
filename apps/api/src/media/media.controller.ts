import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import type { MediaResponse, MediaUploadResponse } from '@weboria/shared-types';
import type { RequestSite } from '../common/http/request';
import { CurrentSite, SiteAccessGuard } from '../sites/site-access.guard';
import { CreateMediaUploadDto } from './media.dto';
import { MediaService } from './media.service';

/** Identifiant de photo : un format invalide donne 404, comme une photo d'un autre site. */
const MediaId = () =>
  Param('mediaId', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND }));

/** Photos d'un site (éditeur « Mon site »). */
@Controller('sites/:siteId/media')
@UseGuards(SiteAccessGuard)
export class MediaController {
  constructor(private readonly media: MediaService) {}

  /** Formulaire d'envoi présigné vers le stockage. */
  @Post()
  createUpload(
    @CurrentSite() site: RequestSite,
    @Body() body: CreateMediaUploadDto,
  ): Promise<MediaUploadResponse> {
    return this.media.createUpload(site.id, body);
  }

  /** Fichier envoyé : lance le redimensionnement. */
  @Post(':mediaId/complete')
  @HttpCode(HttpStatus.ACCEPTED)
  complete(@CurrentSite() site: RequestSite, @MediaId() mediaId: string): Promise<MediaResponse> {
    return this.media.complete(site.id, mediaId);
  }

  /** État du traitement (le dashboard interroge jusqu'à READY ou FAILED). */
  @Get(':mediaId')
  find(@CurrentSite() site: RequestSite, @MediaId() mediaId: string): Promise<MediaResponse> {
    return this.media.find(site.id, mediaId);
  }
}
