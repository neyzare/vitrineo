import { RenderMode, ServerRoute } from '@angular/ssr';

// Tout est pré-rendu au build (fichiers statiques servis par le CDN), aucune page à la requête.
export const serverRoutes: ServerRoute[] = [{ path: '**', renderMode: RenderMode.Prerender }];
