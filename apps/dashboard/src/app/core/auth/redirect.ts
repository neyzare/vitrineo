/**
 * Chemin de retour après connexion, limité à un chemin interne (`/prospects?page=2`) :
 * refuse `//pirate.example`, `/\pirate.example` et les URL absolues (redirection ouverte).
 */
export function safeRedirect(value: string | null | undefined): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) {
    return '/';
  }
  return value;
}
