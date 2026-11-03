import { ChangeDetectionStrategy, Component } from '@angular/core';

/**
 * Bandeau de consentement à la mesure avancée (même fonctionnement que les sites des clients :
 * le script `/site.js`, servi par apps/sites, l'affiche tant qu'aucun choix n'est fait).
 * « Refuser » et « Accepter » ont le même poids. Sans JavaScript : ni mesure ni bandeau.
 */
@Component({
  selector: 'vl-consent-banner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section
      data-consent
      hidden
      aria-labelledby="consentement-titre"
      class="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-xl rounded-[14px] border border-line bg-surface p-5 text-ink shadow-xl sm:inset-x-6 sm:bottom-6"
    >
      <h2 id="consentement-titre" class="font-display text-base font-bold">
        Votre accord pour améliorer Weboria
      </h2>
      <p class="mt-2 text-sm leading-relaxed text-ink-2">
        Nous mesurons l’audience de ce site de façon anonyme. Avec votre accord, nous retenons aussi
        vos visites (pages consultées, retours, campagne qui vous amène) pour comprendre ce qui vous
        est utile. Aucune publicité, aucune donnée vendue ni partagée. Votre choix est gardé 6 mois
        et modifiable à tout moment en bas de page.
        <a href="/confidentialite/" class="underline">En savoir plus</a>
      </p>
      <div class="mt-4 grid grid-cols-2 gap-3">
        <button
          type="button"
          data-choice="0"
          class="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-[10px] border border-ink px-4 text-sm font-semibold hover:bg-ink hover:text-surface"
        >
          Refuser
        </button>
        <button
          type="button"
          data-choice="1"
          class="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-[10px] border border-ink px-4 text-sm font-semibold hover:bg-ink hover:text-surface"
        >
          Accepter
        </button>
      </div>
    </section>
  `,
})
export class ConsentBanner {}
