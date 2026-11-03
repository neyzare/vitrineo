import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  BILLING_ERRORS,
  hasFeature,
  PLAN_DETAILS,
  type PlanFeature,
  planFor,
} from '@weboria/shared-types';
import type { AppRequest } from '../common/http/request';

export const REQUIRED_FEATURE = 'requiredFeature';

/** Réserve une route à une fonctionnalité de formule (après SiteAccessGuard). */
export const RequiresFeature = (feature: PlanFeature) => SetMetadata(REQUIRED_FEATURE, feature);

/**
 * Droits par formule : 403 `PLAN_REQUIRED` (avec la formule qui débloque) quand la formule
 * effective du site ne comprend pas la fonctionnalité. S'appuie sur `request.site.plan`, posé
 * par SiteAccessGuard dans la même requête que l'accès : aucun accès en base de plus.
 */
@Injectable()
export class FeatureGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const feature = this.reflector.getAllAndOverride<PlanFeature | undefined>(REQUIRED_FEATURE, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!feature) return true;
    const site = context.switchToHttp().getRequest<AppRequest>().site;
    if (!site) throw new Error('FeatureGuard utilisé sans SiteAccessGuard.');
    if (hasFeature(site.plan, feature)) return true;
    throw planRequired(feature);
  }
}

/** 403 `PLAN_REQUIRED`, avec la formule qui débloque la fonctionnalité. */
export function planRequired(feature: PlanFeature): ForbiddenException {
  const required = planFor(feature);
  return new ForbiddenException({
    message: `Disponible avec la formule ${PLAN_DETAILS[required].label}.`,
    code: BILLING_ERRORS.planRequired,
    plan: required,
  });
}
