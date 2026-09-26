import { isDevMode } from '@angular/core';
import { Route } from '@angular/router';

export const appRoutes: Route[] = [
  { path: '', loadComponent: () => import('./home/home').then((m) => m.Home) },
  {
    // Planche du design system : disponible en développement uniquement.
    path: 'styleguide',
    canMatch: [() => isDevMode()],
    loadComponent: () => import('./styleguide/styleguide').then((m) => m.Styleguide),
  },
];
