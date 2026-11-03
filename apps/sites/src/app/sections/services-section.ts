import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { NgIcon } from '@ng-icons/core';
import { effectiveVariant, type SectionOf } from '@weboria/site-schema';
import { SERVICE_ICONS } from '../core/icons';
import { SITE } from '../core/site';
import { isSignature } from '../signature/signature';

/**
 * Services (maquette SiteDispositions) : `cards` (grille avec photo ou illustration), `list`
 * (liste compacte avec icônes, pour beaucoup de services), `alternating` (photo et texte en
 * alternance, pour mettre en avant quelques services).
 */
@Component({
  selector: 'vs-services-section',
  imports: [NgIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block bg-surface' },
  template: `
    <div
      class="mx-auto max-w-6xl gap-8 px-5 py-14 sm:px-8 lg:py-20"
      [class]="
        variant() === 'list' && !signature
          ? 'grid md:grid-cols-[2fr_3fr] md:gap-14'
          : 'flex flex-col'
      "
    >
      <h2
        [id]="section().id + '-titre'"
        class="section-title font-display text-3xl font-bold tracking-[-0.02em] text-ink sm:text-4xl"
      >
        {{ section().title }}
      </h2>
      @switch (signature ? 'signature' : variant()) {
        @case ('signature') {
          <!-- Styles Premium : index numéroté (photo, numéro, titre en grand, description). -->
          <ol class="sig-services">
            @for (service of section().items; track $index; let i = $index) {
              <li class="sig-service">
                @if (service.image; as image) {
                  <img
                    class="sig-service-image"
                    [src]="image.url"
                    [alt]="image.alt"
                    [width]="image.width"
                    [height]="image.height"
                    loading="lazy"
                    decoding="async"
                  />
                }
                <span class="sig-service-number font-display" aria-hidden="true">{{
                  number(i)
                }}</span>
                <div class="sig-service-text flex flex-col gap-3">
                  <h3 class="font-display text-ink">{{ service.title }}</h3>
                  <p class="text-base leading-relaxed text-muted">{{ service.description }}</p>
                </div>
              </li>
            }
          </ol>
        }
        @case ('list') {
          <ul class="grid content-start gap-x-8 sm:grid-cols-2">
            @for (service of section().items; track $index) {
              <li class="flex gap-4 border-b border-line py-5">
                <span
                  class="flex size-11 shrink-0 items-center justify-center rounded-tile bg-primary-soft text-primary-dark"
                  aria-hidden="true"
                >
                  <ng-icon [name]="icon($index)" size="22" />
                </span>
                <div class="flex flex-col gap-1">
                  <h3 class="text-[17px] font-bold text-ink">{{ service.title }}</h3>
                  <p class="text-[15px] leading-relaxed text-muted">{{ service.description }}</p>
                </div>
              </li>
            }
          </ul>
        }
        @case ('alternating') {
          <ul class="flex flex-col gap-12">
            @for (service of section().items; track $index; let odd = $odd) {
              <li class="grid items-center gap-6 md:grid-cols-2 md:gap-12">
                @if (service.image; as image) {
                  <img
                    class="aspect-[16/10] w-full rounded-block object-cover"
                    [class.md:order-last]="odd"
                    [src]="image.url"
                    [alt]="image.alt"
                    [width]="image.width"
                    [height]="image.height"
                    loading="lazy"
                    decoding="async"
                  />
                } @else {
                  <span
                    class="flex aspect-[16/10] items-center justify-center rounded-block bg-background text-ink-2"
                    [class.md:order-last]="odd"
                    aria-hidden="true"
                  >
                    <ng-icon [name]="icon($index)" size="48" />
                  </span>
                }
                <div class="flex flex-col gap-3">
                  <h3 class="font-display text-[28px] font-bold tracking-[-0.02em] text-ink">
                    {{ service.title }}
                  </h3>
                  <p class="text-lg leading-relaxed text-muted">{{ service.description }}</p>
                </div>
              </li>
            }
          </ul>
        }
        @default {
          <ul class="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            @for (service of section().items; track $index) {
              <li class="style-card flex flex-col overflow-hidden rounded-tile bg-background">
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
                    class="flex h-28 items-center justify-center bg-line text-ink-2"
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
        }
      }
    </div>
  `,
})
export class ServicesSection {
  readonly section = input.required<SectionOf<'services'>>();
  protected readonly variant = computed(() => effectiveVariant(this.section()));
  protected readonly signature = isSignature(inject(SITE).style);

  protected number(index: number): string {
    return String(index + 1).padStart(2, '0');
  }

  protected icon(index: number): string {
    return SERVICE_ICONS[index % SERVICE_ICONS.length] ?? 'lucideWrench';
  }
}
