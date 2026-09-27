import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatDays, formatTime, telHref } from '../core/format';
import { SITE } from '../core/site';

/** Pied de page : coordonnées, horaires, pages légales. */
@Component({
  selector: 'vs-site-footer',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block bg-ink text-surface' },
  template: `
    <div class="mx-auto grid max-w-6xl gap-8 px-5 py-12 sm:px-8 md:grid-cols-3">
      <div class="flex flex-col gap-2">
        <p class="font-display text-lg font-bold">{{ business.name }}</p>
        <address class="text-sm leading-relaxed text-surface/75 not-italic">
          {{ business.address.street }}<br />
          {{ business.address.postalCode }} {{ business.address.city }}
        </address>
      </div>
      <div class="flex flex-col gap-2 text-sm">
        <p class="font-semibold">Nous joindre</p>
        <a [href]="tel" class="text-surface/85 hover:text-surface">{{ business.phone }}</a>
        @if (business.email) {
          <a
            [href]="'mailto:' + business.email"
            class="break-all text-surface/85 hover:text-surface"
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
    </div>
    <div class="border-t border-surface/15">
      <div
        class="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-5 py-5 text-xs text-surface/70 sm:px-8"
      >
        <span>© {{ year }} {{ business.name }}</span>
        <a routerLink="/mentions-legales" class="py-2 hover:text-surface">Mentions légales</a>
        <a routerLink="/confidentialite" class="py-2 hover:text-surface">Confidentialité</a>
        <span class="flex-1"></span>
        <span>Site réalisé avec Vitrio</span>
      </div>
    </div>
  `,
})
export class SiteFooter {
  private readonly site = inject(SITE);
  protected readonly business = this.site.content.business;
  protected readonly tel = telHref(this.business.phone);
  protected readonly year = new Date().getFullYear();
  protected readonly hours = this.business.hours.map(
    (slot) => `${formatDays(slot.days)} : ${formatTime(slot.opens)} à ${formatTime(slot.closes)}`,
  );
}
