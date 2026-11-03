import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import {
  effectiveVariant,
  findSection,
  sectionRoute,
  type SectionOf,
  type SiteContent,
} from '@weboria/site-schema';
import { formatRating, telHref } from '../core/format';
import { SITE } from '../core/site';
import { isSignature } from '../signature/signature';

/**
 * Héros (maquettes AppMonSite et SiteDispositions) : accroche, deux appels à l'action, points
 * forts, photo. Dispositions : `split` (texte et photo), `photo` (plein fond), `centered`.
 */
@Component({
  selector: 'vs-hero-section',
  imports: [NgIcon, NgTemplateOutlet, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'on-dark band block bg-(--band-bg)',
    '[class.band-light]': "variant() === 'centered'",
    '[class.relative]': "variant() === 'photo'",
  },
  template: `
    <!-- Textes et boutons, communs aux trois dispositions (maquette SiteDispositions). -->
    <ng-template #text let-centered>
      <div class="flex flex-1 flex-col gap-5" [class.items-center]="centered">
        @if (section().badge) {
          <span
            class="rounded-full bg-mint px-3 py-1 text-xs font-semibold text-mint-ink sm:text-sm"
            [class.self-start]="!centered"
            >{{ section().badge }}</span
          >
        }
        <h1
          [id]="section().id + '-titre'"
          class="font-display text-[34px] leading-[1.08] font-bold tracking-[-0.02em] text-balance text-(--band-ink) sm:text-5xl"
        >
          {{ section().title }}
        </h1>
        <p class="max-w-xl text-base leading-relaxed text-(--band-muted) sm:text-lg">
          {{ section().subtitle }}
        </p>
        <div class="flex flex-col gap-3 sm:flex-row">
          @if (booking) {
            <!-- Réservation en ligne ouverte (Premium) : l'appel principal mène au calendrier. -->
            <a
              routerLink="/rendez-vous"
              class="style-button inline-flex h-[54px] items-center justify-center rounded-tile bg-accent px-6 text-base font-semibold text-ink hover:bg-accent-hover"
              >Prendre rendez-vous</a
            >
          } @else if (contact; as target) {
            <!-- routerLink + fragment : relatif à la base (site, aperçu), page du contact comprise. -->
            <a
              [routerLink]="target.route"
              [fragment]="target.fragment"
              class="style-button inline-flex h-[54px] items-center justify-center rounded-tile bg-accent px-6 text-base font-semibold text-ink hover:bg-accent-hover"
              >{{ section().primaryCta }}</a
            >
          } @else {
            <a
              [href]="tel"
              class="style-button inline-flex h-[54px] items-center justify-center rounded-tile bg-accent px-6 text-base font-semibold text-ink hover:bg-accent-hover"
              >{{ section().primaryCta }}</a
            >
          }
          @if (section().secondaryCta) {
            <a
              [href]="tel"
              class="style-button inline-flex h-[54px] items-center justify-center gap-2 rounded-tile border border-(--band-line) px-6 text-base font-semibold text-(--band-ink) hover:bg-(--band-hover)"
            >
              <ng-icon name="lucidePhone" size="18" aria-hidden="true" />{{
                section().secondaryCta
              }}
            </a>
          }
        </div>
        @if (rating || section().highlights.length) {
          <ul
            class="flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold text-(--band-accent)"
            [class.justify-center]="centered"
          >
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
    </ng-template>

    @switch (variant()) {
      @case ('photo') {
        <!-- Photo en plein fond, voile sombre : texte toujours blanc, quel que soit le style. -->
        @if (section().image; as image) {
          <img
            class="absolute inset-0 size-full object-cover"
            [src]="image.url"
            [alt]="image.alt"
            [width]="image.width"
            [height]="image.height"
            fetchpriority="high"
            decoding="async"
          />
        }
        <div class="hero-veil absolute inset-0" aria-hidden="true"></div>
        <div
          class="on-photo relative mx-auto flex max-w-6xl px-5 py-20 sm:px-8 lg:py-28 [&>div]:max-w-2xl"
        >
          <ng-container *ngTemplateOutlet="text; context: { $implicit: false }" />
        </div>
      }
      @case ('centered') {
        <div class="mx-auto flex max-w-4xl flex-col px-5 py-16 text-center sm:px-8 lg:py-24">
          <ng-container *ngTemplateOutlet="text; context: { $implicit: true }" />
        </div>
        @if (signature && section().image; as image) {
          <!-- Styles Premium : la photo en large, sous le texte centré. -->
          <div class="sig-hero-frame mx-auto max-w-6xl px-5 pb-16 sm:px-8 lg:pb-24">
            <img
              class="aspect-[21/9] w-full rounded-block object-cover"
              [src]="image.url"
              [alt]="image.alt"
              [width]="image.width"
              [height]="image.height"
              fetchpriority="high"
              decoding="async"
            />
          </div>
        }
      }
      @default {
        <div
          class="mx-auto flex max-w-6xl flex-col gap-10 px-5 py-14 sm:px-8 md:flex-row md:items-center lg:py-20"
        >
          <ng-container *ngTemplateOutlet="text; context: { $implicit: false }" />
          @if (section().image; as image) {
            <img
              class="hero-photo aspect-square w-full rounded-block object-cover md:w-[320px]"
              [src]="image.url"
              [alt]="image.alt"
              [width]="image.width"
              [height]="image.height"
              fetchpriority="high"
              decoding="async"
            />
          } @else {
            <div
              class="hidden size-[280px] shrink-0 items-center justify-center rounded-block bg-(--band-hover) text-(--band-accent) md:flex"
              aria-hidden="true"
            >
              <ng-icon name="lucideWrench" size="64" />
            </div>
          }
        </div>
      }
    }
  `,
})
export class HeroSection {
  readonly section = input.required<SectionOf<'hero'>>();
  /** Disposition rendue (repli sur `split` sans photo, voir effectiveVariant). */
  protected readonly variant = computed(() => effectiveVariant(this.section()));

  private readonly site = inject(SITE);
  protected readonly signature = isSignature(this.site.style);
  /** Réservation en ligne ouverte (Premium, réglage activé). */
  protected readonly booking = this.site.appointments === true;
  protected readonly tel = telHref(this.site.content.business.phone);
  protected readonly rating = ratingLabel(findSection(this.site.content, 'reviews'));
  /** Le bouton principal mène au formulaire de contact s'il est affiché, sinon appelle. */
  protected readonly contact = contactLink(this.site.content, this.site.multiPage === true);
}

/** Note Google, seulement si elle vient de la synchronisation (jamais saisie à la main). */
function ratingLabel(reviews: SectionOf<'reviews'> | undefined): string | null {
  const summary = reviews?.googleSummary;
  return summary ? `${formatRating(summary.rating)} sur Google (${summary.count} avis)` : null;
}

function contactLink(
  content: SiteContent,
  multiPage: boolean,
): { route: string; fragment: string } | null {
  const contact = findSection(content, 'contact');
  return contact
    ? { route: `/${sectionRoute(content, contact.id, multiPage)}`, fragment: contact.id }
    : null;
}
