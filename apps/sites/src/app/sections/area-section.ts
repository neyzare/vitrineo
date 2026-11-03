import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import {
  cityPagePath,
  citySlug,
  effectiveVariant,
  type SectionOf,
  visibleCityPages,
} from '@weboria/site-schema';
import { SITE } from '../core/site';

/** Zone d'intervention : communes desservies. Dispositions : `chips` (pastilles), `split`. */
@Component({
  selector: 'vs-area-section',
  imports: [NgIcon, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block bg-surface' },
  template: `
    @if (variant() === 'split') {
      <!-- Communes en colonnes à côté du titre. Pas de carte : ni service tiers ni traceur. -->
      <div
        class="mx-auto grid max-w-6xl items-center gap-10 px-5 py-14 sm:px-8 md:grid-cols-[2fr_3fr] lg:py-20"
      >
        <div class="style-card flex flex-col gap-3 rounded-block bg-primary-soft p-8">
          <ng-icon name="lucideMapPin" size="36" class="text-(--site-primary)" aria-hidden="true" />
          <h2
            [id]="section().id + '-titre'"
            class="font-display text-[28px] font-bold tracking-[-0.02em] text-ink"
          >
            {{ section().title }}
          </h2>
          @if (section().text) {
            <p class="text-[17px] leading-relaxed text-muted">{{ section().text }}</p>
          }
        </div>
        <ul class="columns-1 gap-8 text-base leading-loose text-ink-2 sm:columns-2 lg:columns-3">
          @for (city of section().cities; track city) {
            <li class="break-inside-avoid">
              @if (link(city); as path) {
                <a [routerLink]="path" class="underline-offset-4 hover:underline">{{ city }}</a>
              } @else {
                {{ city }}
              }
            </li>
          }
        </ul>
      </div>
    } @else {
      <div class="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-14 sm:px-8 lg:py-20">
        <div class="flex flex-col gap-3">
          <h2
            [id]="section().id + '-titre'"
            class="section-title font-display text-3xl font-bold tracking-[-0.02em] text-ink sm:text-4xl"
          >
            {{ section().title }}
          </h2>
          @if (section().text) {
            <p class="max-w-2xl text-[17px] leading-relaxed text-muted">{{ section().text }}</p>
          }
        </div>
        <ul class="flex flex-wrap gap-2">
          @for (city of section().cities; track city) {
            <li
              class="flex items-center gap-1.5 rounded-full border border-line bg-background px-3.5 py-2 text-sm font-medium text-ink-2"
            >
              <ng-icon name="lucideMapPin" size="14" aria-hidden="true" />
              @if (link(city); as path) {
                <a [routerLink]="path" class="underline-offset-4 hover:text-ink hover:underline">{{
                  city
                }}</a>
              } @else {
                {{ city }}
              }
            </li>
          }
        </ul>
      </div>
    }
  `,
})
export class AreaSection {
  readonly section = input.required<SectionOf<'area'>>();
  protected readonly variant = computed(() => effectiveVariant(this.section()));

  private readonly site = inject(SITE);
  /** Pages par ville servies, par ville (maillage interne : la commune devient un lien). */
  private readonly cityPages = new Map(
    visibleCityPages(this.site.content, this.site.cityPages === true).map((page) => [
      citySlug(page.city),
      `/${cityPagePath(page)}`,
    ]),
  );

  protected link(city: string): string | null {
    return this.cityPages.get(citySlug(city)) ?? null;
  }
}
