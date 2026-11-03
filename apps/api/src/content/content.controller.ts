import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PREVIEW_PATH_PREFIX } from '@weboria/shared-types';
import type {
  PreviewLinkResponse,
  PublishResponse,
  SaveDraftResponse,
  SiteEditorResponse,
  SiteVersionsResponse,
} from '@weboria/shared-types';
import type { RequestSite } from '../common/http/request';
import type { ApiEnv } from '../config/env';
import { MediaService } from '../media/media.service';
import { CurrentSite, SiteAccessGuard } from '../sites/site-access.guard';
import { PublishDto, SaveDraftDto } from './content.dto';
import { ContentService } from './content.service';
import { PreviewTokenService } from './preview-token.service';

/** Numéro de version : un format invalide donne 404. */
const Version = () =>
  Param('version', new ParseIntPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND }));

/** Éditeur « Mon site » : brouillon, publication, historique, aperçu. */
@Controller('sites/:siteId/content')
@UseGuards(SiteAccessGuard)
export class ContentController {
  private readonly previewUrl: string;
  /** Stockage public : adresses des photos de la banque d'ambiance proposées à l'éditeur. */
  private readonly mediaPublicUrl: string | undefined;

  constructor(
    private readonly content: ContentService,
    private readonly media: MediaService,
    private readonly previewTokens: PreviewTokenService,
    config: ConfigService<ApiEnv, true>,
  ) {
    this.previewUrl = config.get('SITES_PREVIEW_URL', { infer: true });
    this.mediaPublicUrl = config.get('S3_PUBLIC_URL', { infer: true });
  }

  @Get()
  editor(@CurrentSite() site: RequestSite): Promise<SiteEditorResponse> {
    return this.content.editor(site.id, this.media.enabled, this.mediaPublicUrl);
  }

  @Put('draft')
  saveDraft(
    @CurrentSite() site: RequestSite,
    @Body() body: SaveDraftDto,
  ): Promise<SaveDraftResponse> {
    const { revision, ...draft } = body;
    return this.content.saveDraft(site.id, draft, revision, site.plan);
  }

  @Post('publish')
  publish(@CurrentSite() site: RequestSite, @Body() body: PublishDto): Promise<PublishResponse> {
    return this.content.publish(site.id, body.revision);
  }

  @Get('versions')
  versions(@CurrentSite() site: RequestSite): Promise<SiteVersionsResponse> {
    return this.content.versions(site.id);
  }

  @Post('versions/:version/restore')
  restore(@CurrentSite() site: RequestSite, @Version() version: number): Promise<PublishResponse> {
    return this.content.restore(site.id, version);
  }

  /** Lien signé (30 min) de l'aperçu du brouillon, chargé dans l'iframe de l'éditeur. */
  @Post('preview')
  preview(@CurrentSite() site: RequestSite): PreviewLinkResponse {
    const { token, expiresAt } = this.previewTokens.sign(site.id);
    return {
      url: `${this.previewUrl}${PREVIEW_PATH_PREFIX}${token}/`,
      expiresAt: expiresAt.toISOString(),
    };
  }
}
