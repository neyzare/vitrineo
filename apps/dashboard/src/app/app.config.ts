import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { ApplicationConfig, ErrorHandler, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
// Point d'entrée dédié : importer le barrel `@vitrio/ui` ici chargerait toute la
// bibliothèque (CDK, spartan, formulaires) dès le démarrage.
import { provideVitrioIcons } from '@vitrio/ui/icons';
import { appRoutes } from './app.routes';
import { authInterceptor } from './core/auth/auth-interceptor';
import { MonitoringErrorHandler } from './core/monitoring';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    { provide: ErrorHandler, useClass: MonitoringErrorHandler },
    provideRouter(appRoutes, withComponentInputBinding()),
    provideHttpClient(withFetch(), withInterceptors([authInterceptor])),
    provideVitrioIcons(),
  ],
};
