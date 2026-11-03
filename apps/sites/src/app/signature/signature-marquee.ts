import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { findSection } from '@weboria/site-schema';
import { SITE } from '../core/site';

/**
 * Bandeau défilant des services (décoratif : les services sont listés plus bas). Animation en
 * CSS, arrêtée si le visiteur préfère réduire les animations.
 */
@Component({
  selector: 'vs-signature-marquee',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'sig-marquee block overflow-hidden', 'aria-hidden': 'true' },
  template: `
    @if (items.length) {
      <div class="sig-marquee-track flex w-max">
        @for (copy of copies; track copy) {
          <ul class="flex shrink-0">
            @for (item of items; track $index) {
              <li class="sig-marquee-item font-display">{{ item }}</li>
            }
          </ul>
        }
      </div>
    }
  `,
})
export class SignatureMarquee {
  private readonly content = inject(SITE).content;
  /** Assez d'éléments pour couvrir les grands écrans, deux copies pour une boucle sans à-coup. */
  protected readonly items = repeat(
    [
      ...(findSection(this.content, 'services')?.items.map((item) => item.title) ?? []),
      this.content.business.address.city,
    ],
    8,
  );
  protected readonly copies = [0, 1];
}

function repeat(values: string[], min: number): string[] {
  if (values.length < 2) return [];
  const out: string[] = [];
  while (out.length < min) out.push(...values);
  return out;
}
