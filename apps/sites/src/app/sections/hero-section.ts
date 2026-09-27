import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { NgIcon } from '@ng-icons/core';
import { findSection, type SectionOf, type SiteContent } from '@vitrio/site-schema';
import { formatRating, telHref } from '../core/format';
import { SITE } from '../core/site';

/** Héros (maquette AppMonSite) : accroche, deux appels à l'action, points forts, photo. */
@Component({
  selector: 'vs-hero-section',
  imports: [NgIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'on-dark block bg-(--site-primary)' },
  template: `
    <div
      class="mx-auto flex max-w-6xl flex-col gap-10 px-5 py-14 sm:px-8 md:flex-row md:items-center lg:py-20"
    >
      <div class="flex flex-1 flex-col gap-5">
        @if (section().badge) {
          <span
            class="self-start rounded-full bg-mint px-3 py-1 text-xs font-semibold text-mint-ink sm:text-sm"
            >{{ section().badge }}</span
          >
        }
        <h1
          [id]="section().id + '-titre'"
          class="font-display text-[34px] leading-[1.08] font-bold tracking-[-0.02em] text-balance text-white sm:text-5xl"
        >
          {{ section().title }}
        </h1>
        <p class="max-w-xl text-base leading-relaxed text-white/85 sm:text-lg">
          {{ section().subtitle }}
        </p>
        <div class="flex flex-col gap-3 sm:flex-row">
          <a
            [href]="contactAnchor"
            class="inline-flex h-[54px] items-center justify-center rounded-tile bg-accent px-6 text-base font-semibold text-ink hover:bg-accent-hover"
            >{{ section().primaryCta }}</a
          >
          @if (section().secondaryCta) {
            <a
              [href]="tel"
              class="inline-flex h-[54px] items-center justify-center gap-2 rounded-tile border border-white/40 px-6 text-base font-semibold text-white hover:bg-white/10"
            >
              <ng-icon name="lucidePhone" size="18" aria-hidden="true" />{{
                section().secondaryCta
              }}
            </a>
          }
        </div>
        @if (rating || section().highlights.length) {
          <ul class="flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold text-mint">
            @if (rating) {
              <li class="flex items-center gap-1.5">
                <ng-icon
                  name="lucideStar"
                  size="16"
                  class="text-accent-border"
                  aria-hidden="true"
                />{{ rating }}
              </li>
            }
            @for (item of section().highlights; track item) {
              <li class="flex items-center gap-1.5">
                <ng-icon name="lucideCheck" size="16" aria-hidden="true" />{{ item }}
              </li>
            }
          </ul>
        }
      </div>
      @if (section().image; as image) {
        <img
          class="aspect-square w-full rounded-block object-cover md:w-[320px]"
          [src]="image.url"
          [alt]="image.alt"
          [width]="image.width"
          [height]="image.height"
          fetchpriority="high"
          decoding="async"
        />
      } @else {
        <div
          class="hidden size-[280px] shrink-0 items-center justify-center rounded-block bg-white/10 text-mint md:flex"
          aria-hidden="true"
        >
          <ng-icon name="lucideWrench" size="64" />
        </div>
      }
    </div>
  `,
})
export class HeroSection {
  readonly section = input.required<SectionOf<'hero'>>();

  private readonly site = inject(SITE);
  protected readonly tel = telHref(this.site.content.business.phone);
  protected readonly rating = ratingLabel(findSection(this.site.content, 'reviews'));
  /** Le bouton principal mène au formulaire de contact s'il est affiché, sinon appelle. */
  protected readonly contactAnchor = contactHref(this.site.content, this.tel);
}

/** Note Google, seulement si elle vient de la synchronisation (jamais saisie à la main). */
function ratingLabel(reviews: SectionOf<'reviews'> | undefined): string | null {
  const summary = reviews?.googleSummary;
  return summary ? `${formatRating(summary.rating)} sur Google (${summary.count} avis)` : null;
}

function contactHref(content: SiteContent, tel: string): string {
  const contact = findSection(content, 'contact');
  return contact ? `#${contact.id}` : tel;
}
