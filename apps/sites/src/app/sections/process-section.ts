import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { SectionOf } from '@vitrio/site-schema';

/** Déroulé : étapes numérotées, dans l'ordre (liste ordonnée, lue comme telle). */
@Component({
  selector: 'vs-process-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block bg-surface' },
  template: `
    <div class="mx-auto flex max-w-6xl flex-col gap-8 px-5 py-14 sm:px-8 lg:py-20">
      <h2
        [id]="section().id + '-titre'"
        class="section-title font-display text-3xl font-bold tracking-[-0.02em] text-ink sm:text-4xl"
      >
        {{ section().title }}
      </h2>
      <ol class="grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
        @for (step of section().steps; track $index; let i = $index) {
          <li class="flex gap-4">
            <span
              class="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft font-display text-lg font-bold text-primary-dark"
              aria-hidden="true"
              >{{ i + 1 }}</span
            >
            <div class="flex flex-col gap-1 border-t border-line pt-2">
              <h3 class="text-[17px] font-bold text-ink">{{ step.title }}</h3>
              <p class="text-[15px] leading-relaxed text-muted">{{ step.text }}</p>
            </div>
          </li>
        }
      </ol>
    </div>
  `,
})
export class ProcessSection {
  readonly section = input.required<SectionOf<'process'>>();
}
