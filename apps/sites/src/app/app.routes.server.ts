import { RenderMode, ServerRoute } from '@angular/ssr';

// Rendu serveur à chaque requête : le contenu dépend du domaine (Host), pas de prerender.
// La mise en cache est assurée par le CDN via Cache-Control (voir server.ts).
export const serverRoutes: ServerRoute[] = [{ path: '**', renderMode: RenderMode.Server }];
