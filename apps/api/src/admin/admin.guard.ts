import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '@vitrio/server-prisma';
import { ADMIN_ERRORS } from '@vitrio/shared-types';
import type { AppRequest } from '../common/http/request';
import type { ApiEnv } from '../config/env';
import { AdminOtpService } from './admin-otp.service';

/**
 * Compte administrateur : réservé aux comptes de `ADMIN_EMAILS` dont l'e-mail est vérifié
 * (une adresse de la liste pas encore inscrite ne doit pas pouvoir être prise par un tiers).
 * Passe après le SessionGuard global. Tout refus donne 404 : l'espace n'est pas révélé.
 */
@Injectable()
export class AdminAccountGuard implements CanActivate {
  private readonly emails: readonly string[];

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService<ApiEnv, true>,
  ) {
    this.emails = config.get('ADMIN_EMAILS', { infer: true });
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const user = context.switchToHttp().getRequest<AppRequest>().user;
    if (!user || !this.emails.includes(user.email.toLowerCase())) throw new NotFoundException();
    const verified = await this.prisma.user.count({
      where: { id: user.id, emailVerifiedAt: { not: null } },
    });
    if (!verified) throw new NotFoundException();
    return true;
  }
}

/**
 * Espace d'administration : compte administrateur ET second facteur saisi pour cette session.
 * Le 403 n'est visible que d'un administrateur (les autres ont reçu 404 avant).
 */
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(
    private readonly account: AdminAccountGuard,
    private readonly otp: AdminOtpService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    await this.account.canActivate(context);
    const user = context.switchToHttp().getRequest<AppRequest>().user;
    if (!user || !(await this.otp.unlocked(user))) {
      throw new ForbiddenException({
        message: 'Saisissez le code de votre application d’authentification.',
        code: ADMIN_ERRORS.otpRequired,
      });
    }
    return true;
  }
}
