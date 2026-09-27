import { ChangeDetectionStrategy, Component, inject, RESPONSE_INIT } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Seo } from '../core/seo';
import { SITE } from '../core/site';

/** Page inconnue d'un site existant : statut 404, non indexée. */
@Component({
  selector: 'vs-not-found-page',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'mx-auto flex max-w-xl flex-col items-center gap-4 px-5 py-20 text-center' },
  template: `
    <h1 class="font-display text-3xl font-bold tracking-[-0.02em] text-ink">Page introuvable</h1>
    <p class="text-[17px] text-muted">Cette page n’existe pas ou a été déplacée.</p>
    <a
      routerLink="/"
      class="inline-flex h-12 items-center rounded-tile bg-ink px-6 font-semibold text-surface hover:bg-ink-hover"
      >Retour à l’accueil</a
    >
  `,
})
export class NotFoundPage {
  constructor() {
    const response = inject(RESPONSE_INIT, { optional: true });
    if (response) response.status = 404;
    const name = inject(SITE).content.business.name;
    inject(Seo).apply({
      title: `Page introuvable - ${name}`,
      description: `Page introuvable sur le site de ${name}.`,
      path: '/',
      index: false,
    });
  }
}
