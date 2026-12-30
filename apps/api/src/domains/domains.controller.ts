import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type {
  DomainSearchResponse,
  DomainTransferCodeResponse,
  SiteDomain,
  SiteDomainsResponse,
} from '@weboria/shared-types';
import { CurrentUser, Public } from '../auth/decorators';
import { ReauthService } from '../auth/reauth.service';
import type { RequestSite, RequestUser } from '../common/http/request';
import { InternalQueryTokenGuard } from '../internal-sites/internal-token.guard';
import { CurrentSite, SiteAccessGuard, SiteRoles } from '../sites/site-access.guard';
import {
  DomainCheckQueryDto,
  HostnameDto,
  SearchDomainsQueryDto,
  TransferCodeDto,
} from './domains.dto';
import { DomainsService } from './domains.service';

/** Domaines d'un site (écran Nom de domaine, étape Domaine). Modifications : propriétaire. */
@Controller('sites/:siteId/domains')
@UseGuards(SiteAccessGuard)
export class DomainsController {
  constructor(
    private readonly domains: DomainsService,
    private readonly reauth: ReauthService,
  ) {}

  @Get()
  list(@CurrentSite() site: RequestSite): Promise<SiteDomainsResponse> {
    return this.domains.list(site.id);
  }

  @Get('search')
  @SiteRoles('OWNER')
  search(
    @CurrentSite() site: RequestSite,
    @CurrentUser() user: RequestUser,
    @Query() query: SearchDomainsQueryDto,
  ): Promise<DomainSearchResponse> {
    return this.domains.search(site.id, user.id, query.q);
  }

  @Post('purchase')
  @SiteRoles('OWNER')
  purchase(@CurrentSite() site: RequestSite, @Body() body: HostnameDto): Promise<SiteDomain> {
    return this.domains.purchase(site.id, body.hostname);
  }

  @Post('connect')
  @SiteRoles('OWNER')
  connect(@CurrentSite() site: RequestSite, @Body() body: HostnameDto): Promise<SiteDomain> {
    return this.domains.connect(site.id, body.hostname);
  }

  @Post(':domainId/check')
  @SiteRoles('OWNER')
  check(
    @CurrentSite() site: RequestSite,
    @Param('domainId', new ParseUUIDPipe()) domainId: string,
  ): Promise<SiteDomain> {
    return this.domains.check(site.id, domainId);
  }

  @Post(':domainId/transfer-code')
  @SiteRoles('OWNER')
  async transferCode(
    @CurrentSite() site: RequestSite,
    @CurrentUser() user: RequestUser,
    @Param('domainId', new ParseUUIDPipe()) domainId: string,
    @Body() body: TransferCodeDto,
  ): Promise<DomainTransferCodeResponse> {
    await this.reauth.assert({
      userId: user.id,
      sessionId: user.sessionId,
      password: body.password,
    });
    return this.domains.transferCode(site.id, domainId);
  }

  @Delete(':domainId')
  @SiteRoles('OWNER')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @CurrentSite() site: RequestSite,
    @Param('domainId', new ParseUUIDPipe()) domainId: string,
  ): Promise<void> {
    return this.domains.remove(site.id, domainId);
  }
}

/**
 * `ask` de Caddy (on-demand TLS) : 200 si un certificat peut être délivré pour ce nom, 404
 * sinon. Réseau interne, jeton dans l'URL (Caddy n'envoie pas d'en-tête).
 */
@Public()
@SkipThrottle()
@Controller('internal/domains')
@UseGuards(InternalQueryTokenGuard)
export class InternalDomainsController {
  constructor(private readonly domains: DomainsService) {}

  @Get('check')
  async check(@Query() query: DomainCheckQueryDto): Promise<{ ok: true }> {
    if (!(await this.domains.allowsCertificate(query.domain))) throw new NotFoundException();
    return { ok: true };
  }
}
