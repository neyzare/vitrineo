import { ApplicationConfig } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideIcons } from '@ng-icons/core';
import { appRoutes } from './app.routes';
import { SITE_ICONS } from './core/icons';

/**
 * Configuration commune. Pas d'hydratation : les sites sont des pages statiques rendues par
 * le serveur, sans JavaScript côté navigateur (poids minimal, voir server.ts).
 */
export const appConfig: ApplicationConfig = {
  providers: [provideRouter(appRoutes), provideIcons(SITE_ICONS)],
};
