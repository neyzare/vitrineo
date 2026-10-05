import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { effectiveVariant, type SectionOf } from '@vitrio/site-schema';

/**
 * Réalisations : photos chargées à la demande (lazy), dimensions réservées. Dispositions :
 * `grid` (grille régulière), `featured` (la première en grand, dès 3 photos).
 */
@Component({
  selector: 'vs-gallery-section',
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
      <ul
        class="grid grid-cols-2 gap-3 md:grid-cols-4"
        [class.md:grid-flow-dense]="variant() === 'featured'"
      >
        @for (item of section().items; track $index; let first = $first) {
          <li [class]="variant() === 'featured' && first ? 'col-span-2 md:row-span-2' : ''">
            <figure class="flex h-full flex-col gap-2">
              <img
                class="w-full rounded-tile object-cover"
                [class]="
                  variant() === 'featured' && first
                    ? 'aspect-[4/3] md:aspect-auto md:h-full'
                    : 'aspect-[4/3]'
                "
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
  protected readonly variant = computed(() => effectiveVariant(this.section()));
}
