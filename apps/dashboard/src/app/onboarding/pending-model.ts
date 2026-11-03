import { SITE_MODEL_IDS, type SiteModelId } from '@weboria/site-schema';

/**
 * Modèle choisi sur la landing (`/creer-mon-site?modele=<id>`), gardé dans le navigateur le
 * temps de créer le compte et le site ; il est ensuite enregistré côté serveur
 * (`Site.onboarding.model`), d'où la reprise depuis n'importe quel appareil. Le choix expire
 * au bout de 7 jours et est effacé à la déconnexion : il ne doit pas resurgir des mois plus
 * tard, ni passer à un autre compte du même navigateur.
 */
const KEY = 'weboria:modele';
const MAX_AGE_MS = 7 * 24 * 3_600_000;

function isModelId(id: unknown): id is SiteModelId {
  return typeof id === 'string' && (SITE_MODEL_IDS as readonly string[]).includes(id);
}

/** Lit `?modele=` dans l'adresse d'arrivée (toute page : la connexion peut rediriger). */
export function rememberModelFromUrl(search: string, now = Date.now()): void {
  const id = new URLSearchParams(search).get('modele');
  if (!isModelId(id)) return;
  try {
    localStorage.setItem(KEY, JSON.stringify({ id, at: now }));
  } catch {
    // Stockage indisponible (navigation privée stricte) : le modèle ne sera pas repris.
  }
}

export function pendingModel(now = Date.now()): SiteModelId | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const { id, at } = JSON.parse(raw) as { id?: unknown; at?: unknown };
    if (isModelId(id) && typeof at === 'number' && now - at <= MAX_AGE_MS) return id;
    forgetPendingModel();
    return null;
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
