import { ChangeDetectionStrategy, Component } from '@angular/core';
import { NgIcon } from '@ng-icons/core';
import { FAQ_ITEMS } from './faq-items';
import { SectionHeading } from './section-heading';

/** Questions fréquentes en `<details>` natifs (maquette Main) : accessibles et sans script. */
@Component({
  selector: 'vl-faq',
  imports: [NgIcon, SectionHeading],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block bg-background' },
  template: `
    <section
      id="questions"
      class="mx-auto flex w-full max-w-[1248px] flex-col items-center gap-12 px-6 py-16 lg:py-24"
      aria-labelledby="questions-title"
    >
      <vl-section-heading headingId="questions-title" title="Questions fréquentes" />
      <div class="flex w-full max-w-[860px] flex-col gap-3">
        @for (item of items; track item.question; let first = $first) {
          <details class="rounded-card border border-line bg-surface px-6 py-5" [open]="first">
            <summary
              class="flex cursor-pointer items-center justify-between gap-4 text-[17px] font-semibold"
            >
              {{ item.question }}
              <ng-icon
                name="lucideChevronDown"
                size="20"
                class="faq-chevron shrink-0 text-muted transition-transform"
                aria-hidden="true"
              />
            </summary>
            <p class="mt-3 text-[15px] leading-[1.6] text-muted">{{ item.answer }}</p>
          </details>
        }
      </div>
    </section>
  `,
})
export class Faq {
  protected readonly items = FAQ_ITEMS;
}
