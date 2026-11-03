import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { effectiveVariant, type SectionOf } from '@weboria/site-schema';
import { formatRating } from '../core/format';

/**
 * Avis (maquette AppMonSite, bandeau clair) : note Google si elle est synchronisée, puis les
 * témoignages. Jamais de « avis vérifiés » : aucune procédure de vérification n'existe ici.
 * Dispositions : `cards` (bandeau clair), `highlight` (un avis en grand sur la couleur du site).
 */
@Component({
  selector: 'vs-reviews-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class]':
      "variant() === 'highlight' ? 'on-dark band block bg-(--band-bg)' : 'block bg-background'",
  },
  template: `
    @if (variant() === 'highlight') {
      <!-- Un avis mis en avant en grand, les autres et la note Google en dessous. -->
      <div
        class="mx-auto flex max-w-5xl flex-col items-center gap-7 px-5 py-16 text-center sm:px-8"
      >
        <h2 [id]="section().id + '-titre'" class="sr-only">{{ section().title }}</h2>
        @if (featured(); as review) {
          <figure class="flex flex-col items-center gap-5">
            <span class="text-xl tracking-[0.2em] text-accent" aria-hidden="true">{{
              stars(review.rating)
            }}</span>
            <blockquote
              class="font-display text-2xl leading-snug font-bold tracking-[-0.02em] text-balance text-(--band-ink) sm:text-[34px]"
            >
              « {{ review.text }} »
            </blockquote>
            <figcaption class="font-semibold text-(--band-ink)">
              {{ review.author }}<span class="sr-only">, note : {{ review.rating }} sur 5</span>
            </figcaption>
          </figure>
        }
        @if (others().length || section().googleSummary) {
          <ul class="grid w-full gap-3 text-left sm:grid-cols-2 lg:grid-cols-3">
            @for (review of others(); track $index) {
              <li class="flex flex-col gap-1.5 rounded-field bg-(--band-hover) p-4">
                <span class="text-[15px] font-semibold text-(--band-ink)">{{ review.author }}</span>
                <span class="text-sm leading-relaxed text-(--band-muted)">{{ review.text }}</span>
              </li>
            }
            @if (section().googleSummary; as summary) {
              <li class="flex items-center gap-3 rounded-field bg-(--band-hover) p-4">
                <span class="font-display text-3xl font-extrabold text-(--band-ink)">{{
                  rating()
                }}</span>
                <span class="text-sm text-(--band-muted)"
                  >Note moyenne sur Google<br />{{ summary.count }} avis</span
                >
              </li>
            }
          </ul>
        }
      </div>
    } @else {
      <div class="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-12 sm:px-8">
        <h2
          [id]="section().id + '-titre'"
          class="section-title font-display text-3xl font-bold tracking-[-0.02em] text-ink sm:text-4xl"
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
              <li class="style-card flex flex-col gap-1.5 rounded-field bg-surface p-4">
                <span class="text-[15px] font-semibold text-ink">{{ review.author }}</span>
                <span class="text-sm leading-relaxed text-muted">{{ review.text }}</span>
              </li>
            }
          </ul>
        </div>
      </div>
    }
  `,
})
export class ReviewsSection {
  readonly section = input.required<SectionOf<'reviews'>>();
  protected readonly variant = computed(() => effectiveVariant(this.section()));
  /** Avis mis en avant : le plus long (le plus parlant), les autres en dessous. */
  protected readonly featured = computed(() =>
    this.section().items.reduce<SectionOf<'reviews'>['items'][number] | undefined>(
      (best, review) => (!best || review.text.length > best.text.length ? review : best),
      undefined,
    ),
  );
  protected readonly others = computed(() =>
    this.section().items.filter((review) => review !== this.featured()),
  );
  protected stars(rating: number): string {
    return '★'.repeat(rating);
  }
  protected readonly rating = computed(() =>
    formatRating(this.section().googleSummary?.rating ?? 0),
  );
}
