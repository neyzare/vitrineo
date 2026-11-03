import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { formatDays, formatTime, telHref } from '../core/format';
import { cityPagePath, visibleCityPages } from '@weboria/site-schema';
import { SITE } from '../core/site';
import { isSignature } from '../signature/signature';

/** Pied de page : coordonnées, horaires, pages légales. */
@Component({
  selector: 'vs-site-footer',
  imports: [RouterLink, RouterLinkActive],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'on-dark block bg-ink text-surface', role: 'contentinfo' },
  template: `
    <div
      class="mx-auto grid max-w-6xl gap-8 px-5 py-12 sm:px-8"
      [class]="cities.length ? 'md:grid-cols-4' : 'md:grid-cols-3'"
    >
      <div class="flex flex-col gap-2">
        <p class="font-display text-lg font-bold">{{ business.name }}</p>
        <address class="text-sm leading-relaxed text-surface/75 not-italic">
          {{ business.address.street }}<br />
          {{ business.address.postalCode }} {{ business.address.city }}
        </address>
      </div>
      <div class="flex flex-col gap-2 text-sm">
        <p class="font-semibold">Nous joindre</p>
        <a
          [href]="tel"
          class="inline-flex min-h-11 items-center text-surface/85 hover:text-surface"
          >{{ business.phone }}</a
        >
        @if (business.email) {
          <a
            [href]="'mailto:' + business.email"
            class="inline-flex min-h-11 items-center break-all text-surface/85 hover:text-surface"
            >{{ business.email }}</a
          >
        }
      </div>
      @if (hours.length || business.hoursNote) {
        <div class="flex flex-col gap-2 text-sm">
          <p class="font-semibold">Horaires</p>
          <ul class="flex flex-col gap-1 text-surface/85">
            @for (slot of hours; track $index) {
              <li>{{ slot }}</li>
            }
            @if (business.hoursNote) {
              <li>{{ business.hoursNote }}</li>
            }
          </ul>
        </div>
      }
      @if (cities.length) {
        <!-- Pages par ville (Premium) : liens sur toutes les pages (maillage interne). -->
        <nav class="flex flex-col gap-2 text-sm" aria-labelledby="pied-villes">
          <p id="pied-villes" class="font-semibold">Villes desservies</p>
          <ul class="flex flex-col">
            @for (city of cities; track city.path) {
              <li>
                <a
                  [routerLink]="city.path"
                  class="inline-flex min-h-9 items-center text-surface/85 hover:text-surface"
                  >{{ city.name }}</a
                >
              </li>
            }
          </ul>
        </nav>
      }
    </div>
    @if (signature) {
      <!-- Styles Premium : le nom en très grand, signature de bas de page (décoratif). -->
      <p class="sig-wordmark mx-auto max-w-6xl px-5 font-display sm:px-8" aria-hidden="true">
        {{ business.name }}
      </p>
    }
    <div class="border-t border-surface/15">
      <div
        class="mx-auto flex max-w-6xl flex-col items-start gap-x-6 px-5 py-4 text-xs text-surface/70 sm:flex-row sm:items-center sm:px-8"
      >
        <span>© {{ year }} {{ business.name }}</span>
        <a
          routerLink="/mentions-legales"
          routerLinkActive
          ariaCurrentWhenActive="page"
          class="inline-flex min-h-11 items-center hover:text-surface"
          >Mentions légales</a
        >
        <a
          routerLink="/confidentialite"
          routerLinkActive
          ariaCurrentWhenActive="page"
          class="inline-flex min-h-11 items-center hover:text-surface"
          >Confidentialité</a
        >
        <!-- Affiché par le script du site : rouvre le bandeau pour changer d'avis. -->
        <button
          type="button"
          data-consent-open
          hidden
          class="inline-flex min-h-11 cursor-pointer items-center hover:text-surface"
        >
          Gérer les cookies
        </button>
        <span class="hidden flex-1 sm:block"></span>
        <span class="py-3">Site réalisé avec Weboria</span>
      </div>
    </div>
  `,
})
export class SiteFooter {
  private readonly site = inject(SITE);
  protected readonly business = this.site.content.business;
  protected readonly signature = isSignature(this.site.style);
  protected readonly cities = visibleCityPages(this.site.content, this.site.cityPages === true).map(
    (page) => ({ name: page.city, path: `/${cityPagePath(page)}` }),
  );
  protected readonly tel = telHref(this.business.phone);
  protected readonly year = new Date().getFullYear();
  protected readonly hours = this.business.hours.map(
    (slot) => `${formatDays(slot.days)} : ${formatTime(slot.opens)} à ${formatTime(slot.closes)}`,
  );
}
