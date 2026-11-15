import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { NgIcon } from '@ng-icons/core';
import { effectiveVariant, type SectionOf } from '@vitrio/site-schema';

/** Atouts : `cards` (cartes en grille), `list` (liste à coches à côté du titre). */
@Component({
  selector: 'vs-benefits-section',
  imports: [NgIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block bg-background' },
  template: `
    <div
      class="mx-auto max-w-6xl gap-8 px-5 py-14 sm:px-8 lg:py-20"
      [class]="list() ? 'grid md:grid-cols-[2fr_3fr] md:gap-14' : 'flex flex-col'"
    >
      <h2
        [id]="section().id + '-titre'"
        class="section-title font-display text-3xl font-bold tracking-[-0.02em] text-ink sm:text-4xl"
      >
        {{ section().title }}
      </h2>
      @if (list()) {
        <ul class="flex flex-col">
          @for (item of section().items; track $index) {
            <li class="flex gap-4 border-b border-line py-5 last:border-b-0">
              <span
                class="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary-dark"
                aria-hidden="true"
              >
                <ng-icon name="lucideCheck" size="18" />
              </span>
              <div class="flex flex-col gap-1">
                <h3 class="text-[17px] font-bold text-ink">{{ item.title }}</h3>
                <p class="text-[15px] leading-relaxed text-muted">{{ item.text }}</p>
              </div>
            </li>
          }
        </ul>
      } @else {
        <ul
          class="grid gap-5 sm:grid-cols-2"
          [class.lg:grid-cols-4]="section().items.length === 4"
          [class.lg:grid-cols-3]="section().items.length === 3"
        >
          @for (item of section().items; track $index) {
            <li class="style-card flex flex-col gap-3 rounded-tile bg-surface p-6">
              <span
                class="flex size-10 items-center justify-center rounded-tile bg-primary-soft text-primary-dark"
                aria-hidden="true"
              >
                <ng-icon name="lucideCheck" size="20" />
              </span>
              <h3 class="text-lg font-semibold text-ink">{{ item.title }}</h3>
              <p class="text-[15px] leading-relaxed text-muted">{{ item.text }}</p>
            </li>
          }
        </ul>
      }
    </div>
  `,
})
export class BenefitsSection {
  readonly section = input.required<SectionOf<'benefits'>>();
  protected readonly list = computed(() => effectiveVariant(this.section()) === 'list');
}
