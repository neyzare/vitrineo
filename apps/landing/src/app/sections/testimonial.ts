import { ChangeDetectionStrategy, Component } from '@angular/core';
import { LANDING_CONTENT } from '../../landing.config';

/** Témoignage d'un vrai client (maquette Main) ; absent de la configuration : section masquée. */
@Component({
  selector: 'vl-testimonial',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block bg-surface' },
  template: `
    @if (testimonial; as item) {
      <section
        class="mx-auto flex w-full max-w-[1248px] flex-col items-center px-6 py-16 lg:py-24"
        aria-label="Témoignage"
      >
        <figure class="flex max-w-[860px] flex-col items-center gap-[26px] text-center">
          <blockquote
            class="font-display text-2xl leading-[1.35] font-medium tracking-[-0.02em] lg:text-[32px]"
          >
            « {{ item.quote }} »
          </blockquote>
          <figcaption class="flex items-center gap-3 text-left">
            <span
              class="flex size-12 items-center justify-center rounded-full bg-ink-2 text-lg font-bold text-surface"
              aria-hidden="true"
              >{{ initials(item.name) }}</span
            >
            <span class="flex flex-col">
              <span class="text-base font-semibold">{{ item.name }}</span>
              <span class="text-sm text-muted">{{ item.role }}</span>
            </span>
          </figcaption>
        </figure>
      </section>
    }
  `,
})
export class Testimonial {
  protected readonly testimonial = LANDING_CONTENT.testimonial;

  protected initials(name: string): string {
    return name
      .split(/\s+/)
      .map((part) => part.charAt(0).toUpperCase())
      .slice(0, 2)
      .join('');
  }
}
