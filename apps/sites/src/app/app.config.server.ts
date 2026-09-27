import { ApplicationConfig, inject, mergeApplicationConfig, REQUEST_CONTEXT } from '@angular/core';
import { provideServerRendering, withRoutes } from '@angular/ssr';
import { appConfig } from './app.config';
import { serverRoutes } from './app.routes.server';
import {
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
      provide: FORM_CONFIG,
      useFactory: () => {
        const context = inject(REQUEST_CONTEXT, { optional: true }) as RenderContext;
        return context?.form ?? {};
      },
    },
  ],
};

export const config = mergeApplicationConfig(appConfig, serverConfig);
