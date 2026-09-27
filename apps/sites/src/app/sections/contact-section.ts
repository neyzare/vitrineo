import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { NgIcon } from '@ng-icons/core';
import type { SectionOf } from '@vitrio/site-schema';
import { formatDays, formatTime, telHref } from '../core/format';
import { SITE } from '../core/site';

/**
 * Contact et devis : appel, e-mail, adresse et horaires. Le formulaire de demande (relié aux
 * prospects) arrive à l'étape 07.
 */
@Component({
  selector: 'vs-contact-section',
  imports: [NgIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'on-dark block bg-(--site-primary)' },
  template: `
    <div class="mx-auto grid max-w-6xl gap-10 px-5 py-14 sm:px-8 md:grid-cols-2 lg:py-20">
      <div class="flex flex-col gap-4">
        <h2
          [id]="section().id + '-titre'"
          class="font-display text-3xl font-bold tracking-[-0.02em] text-white sm:text-4xl"
        >
          {{ section().title }}
        </h2>
        @if (section().text) {
          <p class="text-[17px] leading-relaxed text-white/85">{{ section().text }}</p>
        }
        <a
          [href]="tel"
          class="inline-flex h-[54px] items-center justify-center gap-2 self-start rounded-tile bg-accent px-6 text-base font-semibold text-ink hover:bg-accent-hover"
        >
          <ng-icon name="lucidePhone" size="18" aria-hidden="true" />Appeler le
          {{ business.phone }}
        </a>
      </div>
      <ul class="flex flex-col gap-4 rounded-block bg-surface p-6 text-[15px] text-ink-2">
        @if (business.email) {
          <li class="flex items-start gap-3">
            <ng-icon
              name="lucideMail"
              size="20"
              class="mt-0.5 shrink-0 text-muted"
              aria-hidden="true"
            />
            <a
              [href]="'mailto:' + business.email"
              class="-my-3 inline-flex min-h-11 items-center break-all text-ink hover:underline"
              >{{ business.email }}</a
            >
          </li>
        }
        <li class="flex items-start gap-3">
          <ng-icon
            name="lucideMapPin"
            size="20"
            class="mt-0.5 shrink-0 text-muted"
            aria-hidden="true"
          />
          <address class="not-italic">
            {{ business.address.street }}<br />{{ business.address.postalCode }}
            {{ business.address.city }}
          </address>
        </li>
        @if (hours.length || business.hoursNote) {
          <li class="flex items-start gap-3">
            <ng-icon
              name="lucideClock"
              size="20"
              class="mt-0.5 shrink-0 text-muted"
              aria-hidden="true"
            />
            <span class="flex flex-col gap-0.5">
              @for (slot of hours; track $index) {
                <span>{{ slot }}</span>
              }
              @if (business.hoursNote) {
                <span class="font-semibold text-ink">{{ business.hoursNote }}</span>
              }
            </span>
          </li>
        }
      </ul>
    </div>
  `,
})
export class ContactSection {
  readonly section = input.required<SectionOf<'contact'>>();

  protected readonly business = inject(SITE).content.business;
  protected readonly tel = telHref(this.business.phone);
  protected readonly hours = this.business.hours.map(
    (slot) => `${formatDays(slot.days)} : ${formatTime(slot.opens)} à ${formatTime(slot.closes)}`,
  );
}
