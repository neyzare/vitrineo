import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

export interface SegmentOption<T extends string = string> {
  value: T;
  label: string;
}

let nextGroupId = 0;

/**
 * Choix exclusif compact (« 7 j / 30 j / 3 mois », « Jour / Semaine / Mois »). Repose sur
 * de vrais boutons radio masqués : flèches du clavier, Tab et lecteurs d'écran gérés par
 * le navigateur. `[(value)]` pour lire et écrire la sélection.
 */
@Component({
  selector: 'vt-segmented-control',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    role: 'radiogroup',
    '[attr.aria-label]': 'ariaLabel()',
    class: 'inline-flex gap-0.5 rounded-nav bg-segment p-[3px]',
  },
  template: `
    @for (option of options(); track option.value) {
      <label
        class="relative cursor-pointer rounded-segment px-3 py-1.5 max-lg:py-3.5 text-xs font-medium text-muted transition-colors has-checked:bg-surface has-checked:font-semibold has-checked:text-ink has-checked:shadow-segment has-focus-visible:outline-2 has-focus-visible:outline-primary"
      >
        <input
          type="radio"
          class="sr-only"
          [name]="name"
          [value]="option.value"
          [checked]="option.value === value()"
          (change)="value.set(option.value)"
        />
        {{ option.label }}
      </label>
    }
  `,
})
export class SegmentedControl<T extends string = string> {
  readonly options = input.required<readonly SegmentOption<T>[]>();
  readonly value = model<T>();
  readonly ariaLabel = input.required<string>({ alias: 'aria-label' });

  protected readonly name = `vt-segmented-${nextGroupId++}`;
}
