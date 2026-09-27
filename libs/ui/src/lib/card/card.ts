import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { cn } from '../core/cn';

/**
 * Carte blanche bordée. Avec `title`, affiche un en-tête (titre, sous-titre, actions
 * projetées via `[cardActions]`). `flush` retire le padding (tableaux, listes).
 */
@Component({
  selector: 'vt-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': 'classes()', '[attr.title]': 'null' },
  template: `
    @if (title()) {
      <div
        class="flex items-start justify-between gap-3"
        [class.px-5]="flush()"
        [class.pt-5]="flush()"
      >
        <div class="flex flex-col gap-[3px]">
          <h2 class="text-base font-semibold text-ink">{{ title() }}</h2>
          @if (subtitle()) {
            <p class="text-[13px] text-muted">{{ subtitle() }}</p>
          }
        </div>
        <ng-content select="[cardActions]" />
      </div>
    }
    <ng-content />
  `,
})
export class Card {
  readonly title = input<string>();
  readonly subtitle = input<string>();
  readonly flush = input(false, { transform: booleanAttribute });
  readonly userClass = input<string>('', { alias: 'class' });

  protected readonly classes = computed(() =>
    cn(
      'flex flex-col gap-3.5 rounded-card border border-line bg-surface',
      this.flush() ? 'gap-0 overflow-hidden p-0' : 'p-5',
      this.userClass(),
    ),
  );
}
