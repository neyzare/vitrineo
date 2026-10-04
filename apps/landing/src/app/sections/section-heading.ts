import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Titre centré d'une section (h2 46 px et sous-titre, maquette Main). */
@Component({
  selector: 'vl-section-heading',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex max-w-[760px] flex-col items-center gap-3.5 text-center' },
  template: `
    <h2
      [id]="headingId()"
      class="font-display text-[32px] leading-[1.1] font-bold tracking-[-0.02em] text-ink sm:text-[40px] lg:text-[46px] lg:leading-[1.08]"
    >
      {{ title() }}
    </h2>
    @if (subtitle()) {
      <p class="text-base leading-[1.55] text-muted sm:text-lg">{{ subtitle() }}</p>
    }
  `,
})
export class SectionHeading {
  readonly title = input.required<string>();
  readonly subtitle = input<string>();
  readonly headingId = input.required<string>();
}
