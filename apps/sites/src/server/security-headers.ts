import type { NextFunction, Request, Response } from 'express';

/**
 * En-têtes de sécurité de toutes les réponses des sites (pages, fichiers, erreurs). Pas de CSP
 * sur les scripts : la page n'exécute que le script du site et Turnstile, déjà filtrés au rendu
 * (`stripClientScripts`). L'aperçu du dashboard remplace `frame-ancestors` (son origine).
 */
export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  // Sans includeSubDomains : les sous-domaines d'un client ne sont pas à nous.
  'strict-transport-security': 'max-age=31536000',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  // Formulaire de devis et réservation jamais affichés dans le cadre d'un autre site.
  'content-security-policy': "frame-ancestors 'self'; object-src 'none'; base-uri 'self'",
};

export function securityHeaders(_req: Request, res: Response, next: NextFunction): void {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
  next();
}
