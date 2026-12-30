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
import type { AuthConfigResponse, MeResponse } from '@weboria/shared-types';
import type { Response } from 'express';
import type { AppRequest, RequestUser } from '../common/http/request';
import type { ApiEnv } from '../config/env';
import { AuthService, type IssuedSession } from './auth.service';
import { CurrentUser, Public } from './decorators';
import {
  ForgotPasswordDto,
  LoginDto,
  ResetPasswordDto,
  SignupDto,
  VerifyEmailDto,
} from './dto/auth.dto';
import { GoogleAuthService, type OAuthFlow } from './google-auth.service';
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

  /** Toujours 204 sans session, que l'adresse soit déjà inscrite ou non. */
  @Public()
  @Post('signup')
  @HttpCode(HttpStatus.NO_CONTENT)
  async signup(
    @Body() dto: SignupDto,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.auth.logout(this.currentToken(req));
    clearSessionCookie(res, this.production);
    await this.auth.signup(dto);
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.NO_CONTENT)
  async login(
    @Body() dto: LoginDto,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    this.issue(
      res,
      await this.auth.login(dto, req.ip ?? '', req.get('user-agent'), this.currentToken(req)),
    );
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

  /** Confirmation de l'adresse e-mail (lien reçu après l'inscription). */
  @Public()
  @Post('email/verify')
  @HttpCode(HttpStatus.NO_CONTENT)
  verifyEmail(@Body() dto: VerifyEmailDto): Promise<void> {
    return this.auth.verifyEmail(dto.token);
  }

  /** Renvoi du lien de confirmation (compte connecté ; limité par la file : un envoi par 2 min). */
  @Post('email/resend')
  @HttpCode(HttpStatus.NO_CONTENT)
  resendEmailVerification(@CurrentUser() user: RequestUser): Promise<void> {
    return this.auth.sendEmailVerification(user.id);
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

  /** Démarre « Continuer avec Google ». 404 si Google n'est pas configuré. */
  @Public()
  @Get('google')
  async googleStart(@Res() res: Response): Promise<void> {
    const { url, flow } = await this.google.start();
    setOauthCookie(res, this.production, Buffer.from(JSON.stringify(flow)).toString('base64url'));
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
      res.redirect(this.appUrl);
    } catch (error) {
      this.logger.warn(`Connexion Google refusée : ${(error as Error).message}`);
      res.redirect(`${this.appUrl}/connexion?erreur=google`);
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
