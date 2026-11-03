import { ChangeDetectionStrategy, Component } from '@angular/core';
import { LANDING_CONTENT } from '../../landing.config';

/**
 * Bandeau des métiers (maquette Main). La phrase « Déjà N indépendants » n'apparaît qu'avec un
 * nombre réel configuré (`customersCount`).
 */
@Component({
  selector: 'vl-social-proof',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block bg-background' },
  template: `
    <section
      class="mx-auto flex w-full max-w-[1248px] flex-col items-center gap-4 px-6 py-[30px]"
      aria-label="Métiers"
    >
      @if (count) {
        <p class="text-[15px] font-medium text-muted">
          Déjà {{ count }} indépendants en ligne avec Weboria
        </p>
      } @else {
        <p class="text-[15px] font-medium text-muted">Pensé pour les métiers de proximité</p>
      }
      <ul class="flex flex-wrap justify-center gap-2.5">
        @for (trade of trades; track trade) {
          <li
            class="inline-flex h-9 items-center rounded-full border border-field-border bg-surface px-3.5 text-sm font-semibold text-ink-2"
          >
            {{ trade }}
          </li>
        }
      </ul>
    </section>
  `,
})
export class SocialProof {
  protected readonly count = LANDING_CONTENT.customersCount
    ? new Intl.NumberFormat('fr-FR').format(LANDING_CONTENT.customersCount)
    : null;
  protected readonly trades = [
    'Plombiers',
    'Électriciens',
    'Coiffeurs',
    'Kinés',
    'Coachs sportifs',
    'Photographes',
    'Paysagistes',
    'Restaurants',
  ];
}
