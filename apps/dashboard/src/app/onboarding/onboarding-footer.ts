import { booleanAttribute, ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import { Button } from '@weboria/ui';
import { ONBOARDING_STEP_LABELS } from './onboarding-store';

/** Pied de page d'une étape : Retour, « Étape n sur 5 », Continuer (maquettes Onb1 à Onb5). */
@Component({
  selector: 'vt-onboarding-footer',
  imports: [RouterLink, NgIcon, Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class:
      'sticky bottom-0 z-10 flex items-center gap-3 border-t border-line bg-surface px-5 py-4 lg:px-10',
  },
  template: `
    @if (back(); as back) {
      <a vtButton variant="secondary" [routerLink]="back">
        <ng-icon name="lucideArrowLeft" size="16" aria-hidden="true" />
        Retour
      </a>
    } @else {
      <span class="w-[104px] max-sm:hidden"></span>
    }
    <span class="flex-1 text-center text-[13px] text-muted max-sm:sr-only">
      Étape {{ step() }} sur {{ total }}
    </span>
    <button
      vtButton
      type="button"
      class="ml-auto"
      [attr.aria-disabled]="disabled() || pending() || null"
      (click)="continued.emit()"
    >
      @if (pending()) {
        <ng-icon name="lucideLoaderCircle" size="16" class="animate-spin" aria-hidden="true" />
      }
      {{ label() }}
      @if (!pending()) {
        <ng-icon name="lucideArrowRight" size="16" aria-hidden="true" />
      }
    </button>
  `,
})
export class OnboardingFooter {
  readonly step = input.required<number>();
  /** Lien du bouton Retour ; `null` : pas de retour (première étape). */
  readonly back = input.required<string | null>();
  readonly label = input('Continuer');
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly pending = input(false, { transform: booleanAttribute });
  readonly continued = output<void>();

  protected readonly total = ONBOARDING_STEP_LABELS.length;
}

/** Titre et sous-titre centrés d'une étape. */
@Component({
  selector: 'vt-onboarding-heading',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex max-w-[720px] flex-col items-center gap-2 text-center' },
  template: `
    <h1
      tabindex="-1"
      class="font-display text-[28px] leading-tight font-bold tracking-tight focus:outline-none lg:text-[38px]"
    >
      {{ title() }}
    </h1>
    <p class="text-base leading-normal text-muted lg:text-[17px]">{{ subtitle() }}</p>
  `,
})
export class OnboardingHeading {
  readonly title = input.required<string>();
  readonly subtitle = input.required<string>();
}
