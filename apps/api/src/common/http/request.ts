import type { PlanId, SiteMemberRole } from '@weboria/shared-types';
import type { Request } from 'express';

/** Utilisateur de la session courante, posé par le SessionGuard. */
export interface RequestUser {
  id: string;
  email: string;
  sessionId: string;
}

/** Site résolu et vérifié par le SiteAccessGuard. */
export interface RequestSite {
  id: string;
  role: SiteMemberRole;
  /** Formule effective (`sitePlan`) : droits vérifiés par le FeatureGuard. */
  plan: PlanId | null;
}

export interface AppRequest extends Request {
  user?: RequestUser;
  site?: RequestSite;
}
