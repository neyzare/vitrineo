import { FeatureGuard, RequiresFeature } from '../sites/feature.guard';
import {
  type ArgumentsHost,
  Catch,
  Controller,
  type ExceptionFilter,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Injectable,
  Post,
  Query,
  Res,
  UnauthorizedException,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { SearchConsoleConnectResponse } from '@weboria/shared-types';
import type { Response } from 'express';
import { CurrentUser } from '../auth/decorators';
import type { RequestSite, RequestUser } from '../common/http/request';
import type { ApiEnv } from '../config/env';
import { CurrentSite, SiteAccessGuard, SiteRoles } from '../sites/site-access.guard';
import { SearchConsoleService } from './search-console.service';

/** Connexion de Google Search Console à un site (propriétaire uniquement). */
@Controller('sites/:siteId/integrations/search-console')
@UseGuards(SiteAccessGuard, FeatureGuard)
@SiteRoles('OWNER')
export class SearchConsoleController {
  constructor(private readonly searchConsole: SearchConsoleService) {}

  /** Page de consentement Google à ouvrir (le navigateur y est redirigé par le dashboard). */
  /** Connexion : formule Pro et plus. La déconnexion reste possible sans (jetons révoqués). */
  @Post()
  @RequiresFeature('searchConsole')
  async connect(
    @CurrentSite() site: RequestSite,
    @CurrentUser() user: RequestUser,
  ): Promise<SearchConsoleConnectResponse> {
    return { url: await this.searchConsole.start(site.id, user.id) };
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  disconnect(@CurrentSite() site: RequestSite): Promise<void> {
    return this.searchConsole.disconnect(site.id);
  }
}

/**
 * Session expirée pendant le consentement Google : on renvoie vers la connexion (puis vers
 * l'écran Visibilité), jamais une erreur JSON dans le navigateur.
 */
@Catch(UnauthorizedException)
@Injectable()
export class CallbackLoginRedirect implements ExceptionFilter {
  private readonly appUrl: string;

  constructor(config: ConfigService<ApiEnv, true>) {
    this.appUrl = config.get('APP_URL', { infer: true });
  }

  catch(_exception: UnauthorizedException, host: ArgumentsHost): void {
    host
      .switchToHttp()
      .getResponse<Response>()
      .redirect(`${this.appUrl}/connexion?redirect=${encodeURIComponent('/visibilite')}`);
  }
}

/**
 * Retour de Google (navigation de premier niveau : le cookie de session SameSite=Lax est
 * envoyé). Redirige toujours vers l'écran Visibilité avec l'issue de la connexion.
 */
@Controller('integrations/google')
@UseFilters(CallbackLoginRedirect)
export class GoogleCallbackController {
  private readonly appUrl: string;

  constructor(
    private readonly searchConsole: SearchConsoleService,
    config: ConfigService<ApiEnv, true>,
  ) {
    this.appUrl = config.get('APP_URL', { infer: true });
  }

  @Get('callback')
  async callback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Query('error') error: string | undefined,
    @CurrentUser() user: RequestUser,
    @Res() res: Response,
  ): Promise<void> {
    const { outcome } = await this.searchConsole.finish(
      {
        code: typeof code === 'string' ? code : undefined,
        state: typeof state === 'string' ? state : undefined,
        error: typeof error === 'string' ? error : undefined,
      },
      user.id,
    );
    res.redirect(`${this.appUrl}/visibilite?searchConsole=${outcome}`);
  }
}
