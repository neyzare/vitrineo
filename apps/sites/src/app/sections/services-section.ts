import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { NgIcon } from '@ng-icons/core';
import type { SectionOf } from '@vitrio/site-schema';
import { SERVICE_ICONS } from '../core/icons';

/** Services : cartes avec photo (ou illustration), titre et description. */
@Component({
  selector: 'vs-services-section',
  imports: [NgIcon],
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
      <ul class="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        @for (service of section().items; track $index) {
          <li class="flex flex-col overflow-hidden rounded-tile bg-background">
            @if (service.image; as image) {
              <img
                class="h-44 w-full object-cover"
                [src]="image.url"
                [alt]="image.alt"
                [width]="image.width"
                [height]="image.height"
                loading="lazy"
                decoding="async"
              />
            } @else {
              <span
                class="flex h-28 items-center justify-center bg-[#d9ded6] text-ink-2"
                aria-hidden="true"
              >
                <ng-icon [name]="icon($index)" size="32" />
              </span>
            }
            <div class="flex flex-col gap-1.5 p-5">
              <h3 class="text-lg font-semibold text-ink">{{ service.title }}</h3>
              <p class="text-[15px] leading-relaxed text-muted">{{ service.description }}</p>
            </div>
          </li>
        }
      </ul>
    </div>
  `,
})
export class ServicesSection {
  readonly section = input.required<SectionOf<'services'>>();

  protected icon(index: number): string {
    return SERVICE_ICONS[index % SERVICE_ICONS.length] ?? 'lucideWrench';
  }
}
