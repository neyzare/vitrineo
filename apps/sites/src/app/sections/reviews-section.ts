import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { SectionOf } from '@vitrio/site-schema';
import { formatRating } from '../core/format';

/**
 * Avis (maquette AppMonSite, bandeau clair) : note Google si elle est synchronisée, puis les
 * témoignages. Jamais de « avis vérifiés » : aucune procédure de vérification n'existe ici.
 */
@Component({
  selector: 'vs-reviews-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block bg-background' },
  template: `
    <div class="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-12 sm:px-8">
      <h2
        [id]="section().id + '-titre'"
        class="font-display text-3xl font-bold tracking-[-0.02em] text-ink sm:text-4xl"
      >
        {{ section().title }}
      </h2>
      <div class="flex flex-col gap-4 md:flex-row md:items-stretch">
        @if (section().googleSummary; as summary) {
          <div class="flex items-center gap-4 md:w-64 md:shrink-0">
            <span class="font-display text-5xl font-extrabold text-ink">{{ rating() }}</span>
            <span class="flex flex-col gap-0.5">
              <span class="text-[15px] font-semibold text-ink">Note moyenne sur Google</span>
              <span class="text-sm text-muted">{{ summary.count }} avis sur Google</span>
            </span>
          </div>
        }
        <ul class="grid flex-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          @for (review of section().items; track $index) {
            <li class="flex flex-col gap-1.5 rounded-field bg-surface p-4">
              <span class="text-[15px] font-semibold text-ink">{{ review.author }}</span>
              <span class="text-sm leading-relaxed text-muted">{{ review.text }}</span>
            </li>
          }
        </ul>
      </div>
    </div>
  `,
})
export class ReviewsSection {
  readonly section = input.required<SectionOf<'reviews'>>();
  protected readonly rating = computed(() =>
    formatRating(this.section().googleSummary?.rating ?? 0),
  );
}
