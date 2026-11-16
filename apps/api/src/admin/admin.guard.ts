import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '@vitrio/server-prisma';
import type { AppRequest } from '../common/http/request';
import type { ApiEnv } from '../config/env';

/**
 * Espace d'administration : réservé aux comptes de `ADMIN_EMAILS` dont l'e-mail est vérifié
 * (une adresse de la liste pas encore inscrite ne doit pas pouvoir être prise par un tiers).
 * Passe après le SessionGuard global. Tout refus donne 404 : l'espace n'est pas révélé.
 */
@Injectable()
export class AdminGuard implements CanActivate {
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
