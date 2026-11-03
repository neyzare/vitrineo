import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Logo Weboria : pastille « V » et nom (maquette Main). */
@Component({
  selector: 'vl-logo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex items-center gap-2.5' },
  template: `
    <span
      class="flex size-[34px] items-center justify-center rounded-field bg-primary font-display text-[19px] font-extrabold tracking-[-0.02em] text-surface"
      aria-hidden="true"
      >V</span
    >
    <span
      class="font-display text-[21px] font-bold tracking-[-0.02em]"
      [class.text-ink]="!dark()"
      [class.text-surface]="dark()"
      >Weboria</span
    >
  `,
})
export class Logo {
  /** Sur fond sombre (pied de page). */
  readonly dark = input(false);
}
