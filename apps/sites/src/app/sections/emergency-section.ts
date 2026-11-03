import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { NgIcon } from '@ng-icons/core';
import type { SectionOf } from '@weboria/site-schema';
import { telHref } from '../core/format';
import { SITE } from '../core/site';

/** Urgences : bandeau d'appel direct. */
@Component({
  selector: 'vs-emergency-section',
  imports: [NgIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block bg-accent-soft' },
  template: `
    <div
      class="mx-auto flex max-w-6xl flex-col gap-4 px-5 py-10 sm:px-8 md:flex-row md:items-center"
    >
      <span
        class="flex size-12 shrink-0 items-center justify-center rounded-tile bg-accent text-ink"
        aria-hidden="true"
      >
        <ng-icon name="lucideSiren" size="24" />
      </span>
      <div class="flex flex-1 flex-col gap-1">
        <h2 [id]="section().id + '-titre'" class="font-display text-2xl font-bold text-ink">
          {{ section().title }}
        </h2>
        <p class="text-[15px] text-ink-2">{{ section().text }}</p>
      </div>
      <a
        [href]="tel"
        class="style-button inline-flex h-[54px] items-center justify-center gap-2 rounded-tile bg-ink px-6 font-semibold text-surface hover:bg-ink-hover"
      >
        <ng-icon name="lucidePhone" size="18" aria-hidden="true" />{{ phone }}
      </a>
    </div>
  `,
})
export class EmergencySection {
  readonly section = input.required<SectionOf<'emergency'>>();

  private readonly business = inject(SITE).content.business;
  protected readonly phone = this.business.phone;
  protected readonly tel = telHref(this.business.phone);
}
