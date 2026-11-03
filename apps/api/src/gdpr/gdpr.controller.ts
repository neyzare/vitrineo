import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import {
  type DataExportItem,
  type DeleteAccountRequest,
  PASSWORD_MAX_LENGTH,
} from '@weboria/shared-types';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import type { Response } from 'express';
import { CurrentUser } from '../auth/decorators';
import type { RequestSite, RequestUser } from '../common/http/request';
import { CurrentSite, SiteAccessGuard, SiteRoles } from '../sites/site-access.guard';
import { GdprService } from './gdpr.service';

export class DeleteAccountDto implements DeleteAccountRequest {
  @IsString()
  @MaxLength(200)
  confirmation!: string;

  @IsOptional()
  @IsString()
  @MaxLength(PASSWORD_MAX_LENGTH)
  password?: string;
}

/** Onglet Données et RGPD : export et suppression, réservés aux propriétaires. */
@Controller('sites/:siteId')
@UseGuards(SiteAccessGuard)
@SiteRoles('OWNER')
export class GdprController {
  constructor(private readonly gdpr: GdprService) {}

  @Post('exports')
  @HttpCode(HttpStatus.ACCEPTED)
  requestExport(
    @CurrentSite() site: RequestSite,
    @CurrentUser() user: RequestUser,
  ): Promise<DataExportItem> {
    return this.gdpr.requestExport(site.id, user.id);
  }

  @Get('exports/:exportId/download')
  async download(
    @CurrentSite() site: RequestSite,
    @Param('exportId', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND }))
    exportId: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const file = await this.gdpr.download(site.id, exportId);
    response.setHeader('Cache-Control', 'private, no-store');
    return new StreamableFile(file.stream, {
      type: 'application/zip',
      disposition: `attachment; filename="${file.filename}"`,
      ...(file.size ? { length: file.size } : {}),
    });
  }

  @Post('deletion')
  @HttpCode(HttpStatus.ACCEPTED)
  requestDeletion(
    @CurrentSite() site: RequestSite,
    @CurrentUser() user: RequestUser,
    @Body() body: DeleteAccountDto,
  ): Promise<void> {
    return this.gdpr.requestDeletion(site.id, body.confirmation, {
      userId: user.id,
      sessionId: user.sessionId,
      password: body.password,
    });
  }
}
