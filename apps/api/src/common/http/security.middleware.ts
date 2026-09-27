import { ForbiddenException } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Protection CSRF en complément de SameSite=Lax : toute requête qui modifie des données doit
 * venir exactement de l'origine du dashboard (schéma, hôte et port). Sans en-tête Origin ni
 * Referer, la requête est refusée. `exemptPaths` : routes appelées par des tiers qui ont leur
 * propre vérification (webhook Stripe signé, à l'étape 11).
 */
export function originCheck(appUrl: string, exemptPaths: readonly string[] = []) {
  const allowed = new URL(appUrl).origin;

  return (req: Request, _res: Response, next: NextFunction): void => {
    const exempt = exemptPaths.some((path) => req.path === path || req.path.startsWith(`${path}/`));
    if (SAFE_METHODS.has(req.method) || exempt) {
      next();
      return;
    }
    const source = req.get('origin') ?? req.get('referer');
    let origin: string | null = null;
    try {
      origin = source ? new URL(source).origin : null;
    } catch {
      origin = null;
    }
    if (origin !== allowed) {
      next(new ForbiddenException('Origine de la requête non autorisée.'));
      return;
    }
    next();
  };
}

/** Les réponses de l'API sont personnelles : ni navigateur ni CDN ne doivent les garder. */
export function noStore(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('Cache-Control', 'no-store');
  next();
}
