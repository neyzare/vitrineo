import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
// Point d'entrée dédié : importer le barrel `@vitrio/ui` ici chargerait toute la
// bibliothèque (CDK, spartan, formulaires) dès le démarrage.
import { provideVitrioIcons } from '@vitrio/ui/icons';
import { appRoutes } from './app.routes';
import { authInterceptor } from './core/auth/auth-interceptor';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(appRoutes, withComponentInputBinding()),
    provideHttpClient(withFetch(), withInterceptors([authInterceptor])),
    provideVitrioIcons(),
  ],
};
