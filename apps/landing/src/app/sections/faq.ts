import { ChangeDetectionStrategy, Component } from '@angular/core';
import { LANDING_CONTENT } from '../../landing.config';
import { NgIcon } from '@ng-icons/core';
import { FAQ_ITEMS } from './faq-items';
import { SectionHeading } from './section-heading';

/** Questions fréquentes en `<details>` natifs (maquette Main) : accessibles et sans script. */
@Component({
  selector: 'vl-faq',
  imports: [NgIcon, SectionHeading],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Fond alterné : beige après le témoignage (blanc), blanc s'il est masqué (après les tarifs).
  host: {
    class: 'block',
    '[class.bg-background]': 'afterTestimonial',
    '[class.bg-surface]': '!afterTestimonial',
  },
  template: `
    <section
      id="questions"
      class="mx-auto flex w-full max-w-[1248px] flex-col items-center gap-12 px-6 py-16 lg:py-24"
      aria-labelledby="questions-title"
    >
      <vl-section-heading headingId="questions-title" title="Questions fréquentes" />
      <div class="flex w-full max-w-[860px] flex-col gap-3">
        @for (item of items; track item.question; let first = $first) {
          <details class="rounded-card border border-line bg-surface" [open]="first">
            <summary
              class="flex min-h-11 cursor-pointer items-center justify-between gap-4 px-6 py-5 text-[17px] leading-[normal] font-semibold"
            >
              {{ item.question }}
              <ng-icon
                name="lucideChevronDown"
                size="20"
                class="faq-chevron shrink-0 text-muted transition-transform"
                aria-hidden="true"
              />
            </summary>
            <p class="-mt-2 px-6 pb-5 text-[15px] leading-[1.6] text-muted">{{ item.answer }}</p>
          </details>
        }
      </div>
    </section>
  `,
})
export class Faq {
  protected readonly items = FAQ_ITEMS;
  protected readonly afterTestimonial = LANDING_CONTENT.testimonial !== null;
}
