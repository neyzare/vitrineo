---
name: angular-conventions
description: Conventions Angular du projet (dashboard et sites). À utiliser pour tout code dans apps/dashboard, apps/sites ou libs/ui.
---

# Conventions Angular

- Angular récent uniquement : composants **standalone**, **signals** (`signal`, `computed`,
  `effect`, `input()`, `output()`, `model()`), nouveau control flow (`@if`, `@for` avec
  `track`, `@switch`, `@defer`). Jamais de NgModule, jamais de `*ngIf`/`*ngFor`.
- `inject()` plutôt que l'injection par constructeur.
- `ChangeDetectionStrategy.OnPush` sur tous les composants.
- Formulaires : Reactive Forms typés.
- HTTP : services par domaine (`LeadsApi`, `SitesApi`…) qui retournent des types de
  `libs/shared/types`. État d'écran en signals ; `resource`/`httpResource` si disponible.
- Routing : lazy loading par fonctionnalité (`loadComponent`/`loadChildren`), guards
  fonctionnels.
- Style : Tailwind + composants `libs/ui` (spartan/ui). Pas de CSS global hors tokens.
- Graphiques : ngx-echarts.
- apps/sites (SSR) : aucun accès à `window`/`document` sans `isPlatformBrowser` ou
  `afterNextRender`. Le domaine demandé est lu côté serveur (token REQUEST) ; le contenu
  du site vient de l'API interne ; poser `Cache-Control: public, s-maxage=…,
  stale-while-revalidate=…`. Poids JS minimal : les sites doivent être très légers.
- Tests : composants avec Angular Testing Library ou TestBed, services avec HttpTestingController.
