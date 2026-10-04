import { ApplicationConfig } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideVitrioIcons } from '@vitrio/ui';
import { appRoutes } from './app.routes';

/** Configuration commune. Pas d'hydratation : pages statiques, sans JavaScript côté navigateur. */
export const appConfig: ApplicationConfig = {
  providers: [provideRouter(appRoutes), provideVitrioIcons()],
};
