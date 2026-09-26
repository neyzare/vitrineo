import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { Badge } from '../badge/badge';
import { Card } from '../card/card';

export type KpiTrend = 'up' | 'down' | 'flat';

const BAR_MAX_HEIGHT = 34;

/**
 * Chiffre clé (maquette Accueil) : libellé, valeur, variation, légende et mini-barres
 * dont la dernière est mise en avant. Une baisse n'est pas forcément mauvaise :
 * `positive` indique si la variation est bonne (vert) ou non (rouge).
 */
@Component({
  selector: 'vt-kpi-card',
  imports: [Card, Badge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <vt-card class="h-full gap-2.5">
      <div class="flex items-center justify-between gap-2">
        <span class="text-[13px] font-medium text-muted">{{ label() }}</span>
        @if (delta()) {
          <vt-badge [tone]="positive() ? 'green' : 'red'">{{ arrow() }} {{ delta() }}</vt-badge>
        }
      </div>
      <div class="flex items-end justify-between gap-3">
        <span class="font-display text-[34px] leading-none font-bold tracking-[-0.02em] text-ink">{{
          value()
        }}</span>
        @if (bars().length) {
          <span class="flex h-[34px] items-end gap-[3px]" aria-hidden="true">
            @for (height of barHeights(); track $index; let last = $last) {
              <span
                class="w-1.5 rounded-[2px]"
                [class.bg-primary]="last"
                [class.bg-kpi-bar]="!last"
                [style.height.px]="height"
              ></span>
            }
          </span>
        }
      </div>
      @if (caption()) {
        <span class="text-xs text-faint">{{ caption() }}</span>
      }
    </vt-card>
  `,
})
export class KpiCard {
  readonly label = input.required<string>();
  readonly value = input.required<string>();
  readonly delta = input<string>();
  readonly trend = input<KpiTrend>('up');
  readonly positive = input(true, { transform: booleanAttribute });
  readonly caption = input<string>();
  /** Valeurs des dernières périodes, la plus récente en dernier. */
  readonly bars = input<readonly number[]>([]);

  protected readonly arrow = computed(() => ({ up: '↑', down: '↓', flat: '=' })[this.trend()]);

  protected readonly barHeights = computed(() => {
    const values = this.bars();
    const max = Math.max(...values, 1);
    return values.map((value) => Math.max(4, Math.round((value / max) * BAR_MAX_HEIGHT)));
  });
}
