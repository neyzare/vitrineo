import { Route } from '@angular/router';
import { SiteShell } from './layout/site-shell';
import { CityPageView, isCityPage } from './pages/city-page';
import { HomePage } from './pages/home-page';
import { LegalNoticePage } from './pages/legal-notice-page';
import { NotFoundPage } from './pages/not-found-page';
import { PrivacyPage } from './pages/privacy-page';
import { isSitePage, SitePage } from './pages/site-page';
import { ThanksPage } from './pages/thanks-page';

// Chargement direct (pas de lazy loading) : tout est rendu côté serveur, rien n'est envoyé
// au navigateur.
export const appRoutes: Route[] = [
  {
    path: '',
    component: SiteShell,
    children: [
      { path: '', pathMatch: 'full', component: HomePage },
      { path: 'mentions-legales', component: LegalNoticePage },
      { path: 'confidentialite', component: PrivacyPage },
      { path: 'merci', component: ThanksPage },
      // Pages par ville (Premium) : `ville` est une adresse réservée, jamais une page du site.
      { path: 'ville/:slug', canMatch: [isCityPage], component: CityPageView },
      // Pages d'un site multipage (après les pages fixes, dont les adresses sont réservées).
      { path: ':slug', canMatch: [isSitePage], component: SitePage },
      { path: '**', component: NotFoundPage },
    ],
  },
];
