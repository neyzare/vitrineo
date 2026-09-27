import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { SectionOf } from '@vitrio/site-schema';

/** Réalisations : photos chargées à la demande (lazy), dimensions réservées. */
@Component({
  selector: 'vs-gallery-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block bg-surface' },
  template: `
    <div class="mx-auto flex max-w-6xl flex-col gap-8 px-5 py-14 sm:px-8 lg:py-20">
      <h2
        [id]="section().id + '-titre'"
        class="font-display text-3xl font-bold tracking-[-0.02em] text-ink sm:text-4xl"
      >
        {{ section().title }}
      </h2>
      <ul class="grid grid-cols-2 gap-3 md:grid-cols-4">
        @for (item of section().items; track $index) {
          <li>
            <figure class="flex flex-col gap-2">
              <img
                class="aspect-[4/3] w-full rounded-tile object-cover"
                [src]="item.image.url"
                [alt]="item.image.alt"
                [width]="item.image.width"
                [height]="item.image.height"
                loading="lazy"
                decoding="async"
              />
              @if (item.caption) {
                <figcaption class="text-sm text-muted">{{ item.caption }}</figcaption>
              }
            </figure>
          </li>
        }
      </ul>
    </div>
  `,
})
export class GallerySection {
  readonly section = input.required<SectionOf<'gallery'>>();
}
