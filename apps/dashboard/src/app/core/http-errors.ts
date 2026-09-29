import { HttpErrorResponse } from '@angular/common/http';

/** Message lisible pour l'utilisateur à partir d'une erreur de l'API. */
export function apiErrorMessage(
  error: unknown,
  fallback = 'Une erreur est survenue. Réessayez.',
): string {
  if (!(error instanceof HttpErrorResponse)) return fallback;
  if (error.status === 0) return 'Connexion impossible. Vérifiez votre réseau et réessayez.';
  if (error.status === 429) return 'Trop de tentatives. Réessayez dans quelques minutes.';
  // Erreur du serveur : son message est technique (« Internal server error »), jamais montré.
  if (error.status >= 500) return fallback;
  const message: unknown = error.error?.message;
  if (typeof message === 'string') return message;
  if (Array.isArray(message) && typeof message[0] === 'string') return message[0];
  return fallback;
}
