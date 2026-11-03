import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { effectiveVariant, type SectionOf } from '@weboria/site-schema';

/**
 * Réalisations : photos chargées à la demande (lazy), dimensions réservées. Dispositions :
 * `grid` (grille régulière, légendes sous les photos), `featured` (la première en grand, sa
 * légende posée dessus, dès 5 photos : grande photo et quatre petites).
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
      @if (variant() === 'featured') {
        <ul class="grid grid-cols-2 gap-3 md:auto-rows-[200px] md:grid-cols-4">
          @for (item of section().items; track $index; let first = $first) {
            <li [class]="first ? 'col-span-2 md:row-span-2' : 'h-40 md:h-auto'">
              <figure class="relative h-full">
                <img
                  class="size-full rounded-tile object-cover"
                  [class.aspect-[4/3]]="first"
                  [class.md:aspect-auto]="first"
                  [src]="item.image.url"
                  [alt]="item.image.alt"
                  [width]="item.image.width"
                  [height]="item.image.height"
                  loading="lazy"
                  decoding="async"
                />
                @if (item.caption) {
                  <figcaption
                    class="absolute inset-x-0 bottom-0 rounded-b-tile bg-linear-to-t from-black/75 to-transparent px-4 pt-10 pb-3 text-[15px] font-medium text-white"
                  >
                    {{ item.caption }}
                  </figcaption>
                }
              </figure>
            </li>
          }
        </ul>
      } @else {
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
      }
    </div>
  `,
})
export class GallerySection {
  readonly section = input.required<SectionOf<'gallery'>>();
  protected readonly variant = computed(() => effectiveVariant(this.section()));
}
