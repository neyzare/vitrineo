import { ApplicationConfig, mergeApplicationConfig } from '@angular/core';
import { provideServerRendering, withRoutes } from '@angular/ssr';
import { appConfig } from './app.config';
import { serverRoutes } from './app.routes.server';
import { LANDING_ENV, readLandingEnv } from './core/landing-env';

const serverConfig: ApplicationConfig = {
  providers: [
    provideServerRendering(withRoutes(serverRoutes)),
    // Adresses du déploiement, lues au pré-rendu (LANDING_SITE_URL, LANDING_APP_URL).
    { provide: LANDING_ENV, useFactory: () => readLandingEnv(process.env) },
  ],
};

export const config = mergeApplicationConfig(appConfig, serverConfig);
