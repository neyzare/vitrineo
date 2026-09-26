import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import type { AppRequest } from '../common/http/request';
import type { ApiEnv } from '../config/env';
import { IS_PUBLIC } from './decorators';
import { sessionCookieName, setSessionCookie } from './session-cookie';
import { SessionService } from './session.service';

/**
 * Garde global (APP_GUARD) : toute route exige une session valide, sauf `@Public()`.
 * Pose `request.user` ; renvoie le cookie prolongé quand la session vient d'être renouvelée.
 */
@Injectable()
export class SessionGuard implements CanActivate {
  private readonly production: boolean;

  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
    config: ConfigService<ApiEnv, true>,
  ) {
    this.production = config.get('NODE_ENV', { infer: true }) === 'production';
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const http = context.switchToHttp();
    const request = http.getRequest<AppRequest>();
    const token: unknown = request.cookies?.[sessionCookieName(this.production)];
    if (typeof token !== 'string' || token.length === 0) {
      throw new UnauthorizedException();
    }

    const session = await this.sessions.validate(token);
    if (!session) {
      throw new UnauthorizedException();
    }

    request.user = { id: session.user.id, email: session.user.email, sessionId: session.sessionId };
    if (session.renewedUntil) {
      setSessionCookie(http.getResponse<Response>(), this.production, token, session.renewedUntil);
    }
    return true;
  }
}
