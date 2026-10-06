import { SITE_MODEL_IDS, type SiteModelId } from '@vitrio/site-schema';

/**
 * Modèle choisi sur la landing (`/creer-mon-site?modele=<id>`), gardé dans le navigateur le
 * temps de créer le compte et le site ; il est ensuite enregistré côté serveur
 * (`Site.onboarding.model`), d'où la reprise depuis n'importe quel appareil.
 */
const KEY = 'vitrio:modele';

/** Lit `?modele=` dans l'adresse d'arrivée (toute page : la connexion peut rediriger). */
export function rememberModelFromUrl(search: string): void {
  const id = new URLSearchParams(search).get('modele');
  if (!id || !(SITE_MODEL_IDS as readonly string[]).includes(id)) return;
  try {
    localStorage.setItem(KEY, id);
  } catch {
    // Stockage indisponible (navigation privée stricte) : le modèle ne sera pas repris.
  }
}

export function pendingModel(): SiteModelId | null {
  try {
    const id = localStorage.getItem(KEY);
    return id && (SITE_MODEL_IDS as readonly string[]).includes(id) ? (id as SiteModelId) : null;
  } catch {
    return null;
  }
}

export function forgetPendingModel(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Rien à faire.
  }
}
