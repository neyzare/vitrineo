import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Logger,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SkipThrottle, ThrottlerGuard } from '@nestjs/throttler';
import type { AuthConfigResponse, MeResponse } from '@vitrio/shared-types';
import type { Response } from 'express';
import type { AppRequest, RequestUser } from '../common/http/request';
import type { ApiEnv } from '../config/env';
import { AuthService, type IssuedSession } from './auth.service';
import { CurrentUser, Public } from './decorators';
import { ForgotPasswordDto, LoginDto, ResetPasswordDto, SignupDto } from './dto/auth.dto';
import { dashboardUrl, GoogleAuthService, type OAuthFlow } from './google-auth.service';
import {
  clearOauthCookie,
  clearSessionCookie,
  oauthCookieName,
  sessionCookieName,
  setOauthCookie,
  setSessionCookie,
} from './session-cookie';

/**
 * Authentification. Toutes les routes sont limitées par IP (throttler `auth-ip`, stockage
 * Redis), sauf `GET /auth/me` et `GET /auth/config`.
 */
@Controller('auth')
@UseGuards(ThrottlerGuard)
export class AuthController {
  private readonly logger = new Logger(AuthController.name);
  private readonly production: boolean;
  private readonly appUrl: string;

  constructor(
    private readonly auth: AuthService,
    private readonly google: GoogleAuthService,
    config: ConfigService<ApiEnv, true>,
  ) {
    this.production = config.get('NODE_ENV', { infer: true }) === 'production';
    this.appUrl = config.get('APP_URL', { infer: true });
  }

  @Public()
  @SkipThrottle({ 'auth-ip': true })
  @Get('config')
  config(): AuthConfigResponse {
    return { googleEnabled: this.google.enabled };
  }

  @Public()
  @Post('signup')
  @HttpCode(HttpStatus.NO_CONTENT)
  async signup(
    @Body() dto: SignupDto,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    this.issue(res, await this.auth.signup(dto, req.get('user-agent'), this.currentToken(req)));
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.NO_CONTENT)
  async login(
    @Body() dto: LoginDto,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    this.issue(res, await this.auth.login(dto, req.get('user-agent'), this.currentToken(req)));
  }

  /** Idempotente : 204 même sans session. */
  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(@Req() req: AppRequest, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.auth.logout(this.currentToken(req));
    clearSessionCookie(res, this.production);
  }

  @SkipThrottle({ 'auth-ip': true })
  @Get('me')
  me(@CurrentUser() user: RequestUser): Promise<MeResponse> {
    return this.auth.me(user.id);
  }

  /** Toujours 204, que le compte existe ou non. */
  @Public()
  @Post('password/forgot')
  @HttpCode(HttpStatus.NO_CONTENT)
  forgotPassword(@Body() dto: ForgotPasswordDto): Promise<void> {
    return this.auth.requestPasswordReset(dto.email);
  }

  @Public()
  @Post('password/reset')
  @HttpCode(HttpStatus.NO_CONTENT)
  async resetPassword(
    @Body() dto: ResetPasswordDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.auth.resetPassword(dto);
    clearSessionCookie(res, this.production);
  }

  /**
   * Démarre « Continuer avec Google » ; `redirect` : page du dashboard à rejoindre ensuite.
   * 404 si Google n'est pas configuré.
   */
  @Public()
  @Get('google')
  async googleStart(@Query('redirect') redirect: unknown, @Res() res: Response): Promise<void> {
    const { url, flow } = await this.google.start();
    // Page refusée (externe, trop longue) : elle n'entre pas dans le cookie.
    const accepted = dashboardUrl(this.appUrl, redirect) !== this.appUrl;
    const value = JSON.stringify(accepted ? { ...flow, redirect } : flow);
    setOauthCookie(res, this.production, Buffer.from(value).toString('base64url'));
    res.redirect(url);
  }

  @Public()
  @Get('google/callback')
  async googleCallback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Req() req: AppRequest,
    @Res() res: Response,
  ): Promise<void> {
    const flow = this.readOauthCookie(req);
    clearOauthCookie(res, this.production);
    try {
      const session = await this.google.finish(
        { code, state },
        flow,
        req.get('user-agent'),
        this.currentToken(req),
      );
      this.issue(res, session);
      res.redirect(dashboardUrl(this.appUrl, flow?.redirect));
    } catch (error) {
      this.logger.warn(`Connexion Google refusée : ${(error as Error).message}`);
      const retry = new URLSearchParams({ erreur: 'google' });
      if (flow?.redirect) retry.set('redirect', flow.redirect);
      res.redirect(`${this.appUrl}/connexion?${retry}`);
    }
  }

  private issue(res: Response, session: IssuedSession): void {
    setSessionCookie(res, this.production, session.token, session.expiresAt);
  }

  private currentToken(req: AppRequest): string | undefined {
    const token: unknown = req.cookies?.[sessionCookieName(this.production)];
    return typeof token === 'string' && token ? token : undefined;
  }

  private readOauthCookie(req: AppRequest): OAuthFlow | null {
    const raw: unknown = req.cookies?.[oauthCookieName(this.production)];
    if (typeof raw !== 'string') return null;
    try {
      const flow = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as Partial<OAuthFlow>;
      return typeof flow.state === 'string' &&
        typeof flow.nonce === 'string' &&
        typeof flow.codeVerifier === 'string'
        ? (flow as OAuthFlow)
        : null;
    } catch {
      return null;
    }
  }
}
