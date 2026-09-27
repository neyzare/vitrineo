import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { NgIcon } from '@ng-icons/core';
import type { SectionOf } from '@vitrio/site-schema';

/** Zone d'intervention : communes desservies. */
@Component({
  selector: 'vs-area-section',
  imports: [NgIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block bg-surface' },
  template: `
    <div class="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-14 sm:px-8 lg:py-20">
      <div class="flex flex-col gap-3">
        <h2
          [id]="section().id + '-titre'"
          class="font-display text-3xl font-bold tracking-[-0.02em] text-ink sm:text-4xl"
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
            <ng-icon name="lucideMapPin" size="14" aria-hidden="true" />{{ city }}
          </li>
        }
      </ul>
    </div>
  `,
})
export class AreaSection {
  readonly section = input.required<SectionOf<'area'>>();
}
