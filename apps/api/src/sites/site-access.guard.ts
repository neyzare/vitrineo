import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PrismaService } from '@weboria/server-prisma';
import type { SiteMemberRole } from '@weboria/shared-types';
import { SITE_PLAN_SELECT, sitePlan } from '../billing/site-plan';
import { STRIPE, type StripeContext } from '../billing/stripe.module';
import type { AppRequest, RequestSite } from '../common/http/request';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const SITE_ROLES = 'siteRoles';

/** Restreint une route aux rôles donnés (ex. `@SiteRoles('OWNER')` pour l'abonnement). */
export const SiteRoles = (...roles: SiteMemberRole[]) => SetMetadata(SITE_ROLES, roles);

/**
 * Accès à un site (`:siteId` dans l'URL) : l'utilisateur doit en être membre. À poser au
 * niveau du contrôleur de toute ressource d'un site ; un test vérifie qu'aucune route
 * `:siteId` n'y échappe.
 *
 * Un site inconnu, fermé, un identifiant mal formé ou un site dont l'utilisateur n'est pas
 * membre donnent tous 404 : on ne révèle pas l'existence des sites des autres.
 */
@Injectable()
export class SiteAccessGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector,
    @Optional() @Inject(STRIPE) private readonly stripe: StripeContext | null = null,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AppRequest>();
    const siteId = request.params['siteId'];
    const user = request.user;
    // Les guards passent avant les pipes : on valide le format ici, sinon Prisma lève une 500.
    if (!user || typeof siteId !== 'string' || !UUID.test(siteId)) {
      throw new NotFoundException();
    }

    const membership = await this.prisma.siteMember.findUnique({
      where: { siteId_userId: { siteId, userId: user.id } },
      select: { role: true, site: { select: { status: true, ...SITE_PLAN_SELECT } } },
    });
    if (!membership || membership.site.status === 'CLOSED') {
      throw new NotFoundException();
    }

    const roles = this.reflector.getAllAndOverride<SiteMemberRole[] | undefined>(SITE_ROLES, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (roles && !roles.includes(membership.role)) {
      throw new ForbiddenException();
    }

    request.site = {
      id: siteId,
      role: membership.role,
      plan: sitePlan(membership.site, this.stripe !== null),
    };
    return true;
  }
}

/**
 * Site vérifié par SiteAccessGuard. Seule source de `siteId` pour les services : jamais le
 * corps de la requête (skill multi-tenant-securite).
 */
export const CurrentSite = createParamDecorator(
  (_data: unknown, context: ExecutionContext): RequestSite => {
    const site = context.switchToHttp().getRequest<AppRequest>().site;
    if (!site) {
      throw new Error('@CurrentSite() utilisé sans SiteAccessGuard.');
    }
    return site;
  },
);
