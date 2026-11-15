import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { NgIcon } from '@ng-icons/core';
import type { SectionOf } from '@vitrio/site-schema';

/**
 * Questions fréquentes : accordéon natif (details et summary), sans JavaScript, utilisable au
 * clavier et lu par les lecteurs d'écran sans rien ajouter.
 */
@Component({
  selector: 'vs-faq-section',
  imports: [NgIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block bg-background' },
  template: `
    <div class="mx-auto flex max-w-3xl flex-col gap-8 px-5 py-14 sm:px-8 lg:py-20">
      <h2
        [id]="section().id + '-titre'"
        class="section-title font-display text-3xl font-bold tracking-[-0.02em] text-ink sm:text-4xl"
      >
        {{ section().title }}
      </h2>
      <div class="flex flex-col gap-3">
        @for (item of section().items; track $index) {
          <details class="style-card group rounded-tile bg-surface">
            <summary
              class="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-[17px] font-semibold text-ink [&::-webkit-details-marker]:hidden"
            >
              {{ item.question }}
              <ng-icon
                name="lucideChevronDown"
                size="20"
                class="shrink-0 text-muted group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>
            <p class="px-5 pb-5 text-[15px] leading-relaxed text-muted">{{ item.answer }}</p>
          </details>
        }
      </div>
    </div>
  `,
})
export class FaqSection {
  readonly section = input.required<SectionOf<'faq'>>();
}
