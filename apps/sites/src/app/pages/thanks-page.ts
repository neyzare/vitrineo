import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import { telHref } from '../core/format';
import { Seo } from '../core/seo';
import { SITE } from '../core/site';

/** Après l'envoi du formulaire (Post/Redirect/Get) : confirmation, non indexée. */
@Component({
  selector: 'vs-thanks-page',
  imports: [RouterLink, NgIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'mx-auto flex max-w-xl flex-col items-center gap-4 px-5 py-20 text-center' },
  template: `
    <span
      class="flex size-14 items-center justify-center rounded-full bg-primary-soft text-primary"
      aria-hidden="true"
    >
      <ng-icon name="lucideCheck" size="28" />
    </span>
    <h1 class="font-display text-3xl font-bold tracking-[-0.02em] text-ink">Demande envoyée</h1>
    <p class="text-[17px] leading-relaxed text-muted">
      Merci, {{ business.name }} a bien reçu votre demande et vous recontacte rapidement. Pour une
      urgence, appelez directement le
      <a [href]="tel" class="font-semibold whitespace-nowrap text-ink underline">{{
        business.phone
      }}</a
      >.
    </p>
    <a
      routerLink="/"
      class="inline-flex h-12 items-center rounded-tile bg-ink px-6 font-semibold text-surface hover:bg-ink-hover"
      >Retour à l’accueil</a
    >
  `,
})
export class ThanksPage {
  protected readonly business = inject(SITE).content.business;
  protected readonly tel = telHref(this.business.phone);

  constructor() {
    inject(Seo).apply({
      title: `Demande envoyée - ${this.business.name}`,
      description: `Votre demande a bien été envoyée à ${this.business.name}.`,
      path: '/merci',
      index: false,
    });
  }
}
