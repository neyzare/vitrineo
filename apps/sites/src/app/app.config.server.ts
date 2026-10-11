import { APP_BASE_HREF } from '@angular/common';
import { ApplicationConfig, inject, mergeApplicationConfig, REQUEST_CONTEXT } from '@angular/core';
import { provideServerRendering, withRoutes } from '@angular/ssr';
import { appConfig } from './app.config';
import { serverRoutes } from './app.routes.server';
import {
  BOOKING,
  type BookingState,
  FORM_CONFIG,
  type FormConfig,
  HOSTING,
  type HostingProvider,
  type RenderedSite,
  SITE,
} from './core/site';

type RenderContext = {
  site?: RenderedSite;
  hosting?: HostingProvider;
  form?: FormConfig;
  booking?: BookingState;
  /** Aperçu du brouillon : base des liens (`/apercu/<jeton>/`). */
  baseHref?: string;
} | null;

const serverConfig: ApplicationConfig = {
  providers: [
    provideServerRendering(withRoutes(serverRoutes)),
    {
      // Site résolu par server.ts pour cette requête (jamais partagé entre deux rendus).
      provide: SITE,
      useFactory: () => {
        const context = inject(REQUEST_CONTEXT, { optional: true }) as RenderContext;
        if (!context?.site) throw new Error('Rendu sans site : server.ts doit le fournir.');
        return context.site;
      },
    },
    {
      provide: HOSTING,
      useFactory: () => {
        const context = inject(REQUEST_CONTEXT, { optional: true }) as RenderContext;
        if (!context?.hosting) throw new Error('Rendu sans hébergeur : server.ts doit le fournir.');
        return context.hosting;
      },
    },
    {
      // Liens internes (routerLink) préfixés dans l'aperçu ; `/` pour un site public.
      provide: APP_BASE_HREF,
      useFactory: () => {
        const context = inject(REQUEST_CONTEXT, { optional: true }) as RenderContext;
        return context?.baseHref ?? '/';
      },
    },
    {
      provide: BOOKING,
      useFactory: () => {
        const context = inject(REQUEST_CONTEXT, { optional: true }) as RenderContext;
        return context?.booking ?? {};
      },
    },
    {
      provide: FORM_CONFIG,
      useFactory: () => {
        const context = inject(REQUEST_CONTEXT, { optional: true }) as RenderContext;
        return context?.form ?? {};
      },
    },
  ],
};

export const config = mergeApplicationConfig(appConfig, serverConfig);
