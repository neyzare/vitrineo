import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

/**
 * Bandeau de consentement à la mesure avancée (recommandation CNIL : « Refuser » aussi visible
 * et aussi simple qu'« Accepter », finalité expliquée, choix modifiable à tout moment). Rendu
 * masqué : le script du site l'affiche tant qu'aucun choix n'est fait, et ne l'affiche jamais
 * si le navigateur refuse le suivi. Sans JavaScript, rien n'est mesuré : pas de bandeau.
 */
@Component({
  selector: 'vs-consent-banner',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section
      data-consent
      hidden
      aria-labelledby="consentement-titre"
      class="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-xl rounded-card border border-line bg-surface p-5 text-ink shadow-xl sm:inset-x-6 sm:bottom-6"
    >
      <h2 id="consentement-titre" class="font-display text-base font-bold">
        Votre accord pour mieux vous servir
      </h2>
      <p class="mt-2 text-sm leading-relaxed text-ink-2">
        Ce site mesure son audience de façon anonyme. Avec votre accord, il retient aussi vos
        visites sur ce site (pages consultées, retours, campagne qui vous amène) pour les rattacher
        à votre demande de contact. Aucune publicité, aucune donnée vendue ni partagée. Votre choix
        est gardé 6 mois et modifiable à tout moment en bas de page.
        <a routerLink="/confidentialite" class="underline">En savoir plus</a>
      </p>
      <div class="mt-4 grid grid-cols-2 gap-3">
        <button
          type="button"
          data-choice="0"
          class="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-field border border-ink px-4 text-sm font-semibold hover:bg-ink hover:text-surface"
        >
          Refuser
        </button>
        <button
          type="button"
          data-choice="1"
          class="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-field border border-ink px-4 text-sm font-semibold hover:bg-ink hover:text-surface"
        >
          Accepter
        </button>
      </div>
    </section>
  `,
})
export class ConsentBanner {}
