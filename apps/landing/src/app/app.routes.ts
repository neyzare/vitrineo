import { Route } from '@angular/router';
import { LandingShell } from './layout/landing-shell';
import { HomePage } from './pages/home-page';
import { LegalPage } from './pages/legal-page';
import { NotFoundPage } from './pages/not-found-page';

// Chargement direct : chaque page est pré-rendue au build, rien n'est envoyé au navigateur.
export const appRoutes: Route[] = [
  {
    path: '',
    component: LandingShell,
    children: [
      { path: '', pathMatch: 'full', component: HomePage },
      { path: 'mentions-legales', component: LegalPage },
      { path: 'confidentialite', component: LegalPage },
      { path: 'cgv', component: LegalPage },
      // Pré-rendue puis copiée en 404.html (scripts/postbuild.mjs).
      { path: '404', component: NotFoundPage },
      { path: '**', component: NotFoundPage },
    ],
  },
];

/** Pages indexables, dans l'ordre du sitemap. */
export const INDEXED_PATHS = ['/', '/mentions-legales', '/confidentialite', '/cgv'] as const;
