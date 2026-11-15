import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { effectiveVariant, type SectionOf } from '@vitrio/site-schema';

/**
 * À propos : `text` (texte seul, colonne de lecture), `split` (texte et photo côte à côte ;
 * sans photo, `text` s'affiche). Paragraphes séparés par une ligne vide.
 */
@Component({
  selector: 'vs-about-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block bg-surface' },
  template: `
    <div
      class="mx-auto max-w-6xl gap-8 px-5 py-14 sm:px-8 lg:py-20"
      [class]="split() ? 'grid items-center md:grid-cols-2 md:gap-14' : 'flex flex-col'"
    >
      <div class="flex flex-col gap-5">
        <h2
          [id]="section().id + '-titre'"
          class="section-title font-display text-3xl font-bold tracking-[-0.02em] text-ink sm:text-4xl"
        >
          {{ section().title }}
        </h2>
        <div class="flex max-w-2xl flex-col gap-4 text-[17px] leading-relaxed text-muted">
          @for (paragraph of paragraphs(); track $index) {
            <p>{{ paragraph }}</p>
          }
        </div>
      </div>
      @if (split()) {
        @if (section().image; as image) {
          <img
            class="aspect-[4/3] w-full rounded-block object-cover"
            [src]="image.url"
            [alt]="image.alt"
            [width]="image.width"
            [height]="image.height"
            loading="lazy"
            decoding="async"
          />
        }
      }
    </div>
  `,
})
export class AboutSection {
  readonly section = input.required<SectionOf<'about'>>();
  protected readonly split = computed(() => effectiveVariant(this.section()) === 'split');
  protected readonly paragraphs = computed(() =>
    this.section()
      .text.split(/\n\s*\n/)
      .map((paragraph) => paragraph.trim())
      .filter(Boolean),
  );
}
