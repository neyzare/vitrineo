import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Button } from '@weboria/ui';
import { Seo } from '../core/seo';

/** Page introuvable, pré-rendue en 404.html (jamais indexée). */
@Component({
  selector: 'vl-not-found-page',
  imports: [Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-1 items-center justify-center bg-background px-6 py-24' },
  template: `
    <div class="flex max-w-[480px] flex-col items-center gap-5 text-center">
      <h1 class="font-display text-[34px] font-bold tracking-[-0.02em]">Page introuvable</h1>
      <p class="text-base text-muted">Cette page n’existe pas ou a été déplacée.</p>
      <a vtButton href="/">Retour à l’accueil</a>
    </div>
  `,
})
export class NotFoundPage {
  constructor() {
    inject(Seo).apply({
      title: 'Page introuvable - Weboria',
      description: 'Cette page n’existe pas ou a été déplacée.',
      path: '/404',
      index: false,
    });
  }
}
