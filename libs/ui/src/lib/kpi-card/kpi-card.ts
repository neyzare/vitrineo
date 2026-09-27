import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { Badge } from '../badge/badge';
import { cn } from '../core/cn';

export type KpiTrend = 'up' | 'down' | 'flat';
export type KpiTone = 'green' | 'blue' | 'violet' | 'amber';

const BAR_MAX_HEIGHT = 34;

/** Couleurs des mini-barres : claires pour l'historique, pleine pour la période la plus récente. */
const BAR_TONES: Readonly<Record<KpiTone, { past: string; last: string }>> = {
  green: { past: 'bg-kpi-bar', last: 'bg-primary' },
  blue: { past: 'bg-badge-blue', last: 'bg-status-new' },
  violet: { past: 'bg-badge-violet', last: 'bg-status-quote' },
  amber: { past: 'bg-accent-soft', last: 'bg-status-callback' },
};

/**
 * Chiffre clé (maquette Accueil) : libellé, valeur, variation, légende et mini-barres dont
 * la dernière est mise en avant. Une baisse n'est pas forcément mauvaise : `positive`
 * indique si la variation est bonne (vert) ou non (rouge). `compact` : version mobile
 * (valeur plus petite, variation sous la valeur, sans mini-barres ni légende).
 */
@Component({
  selector: 'vt-kpi-card',
  imports: [Badge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': 'hostClasses()' },
  template: `
    @if (compact()) {
      <span class="text-xs font-medium text-muted">{{ label() }}</span>
      <span class="font-display text-[26px] font-bold tracking-[-0.02em] text-ink">{{
        value()
      }}</span>
      @if (delta()) {
        <vt-badge [tone]="positive() ? 'green' : 'red'">{{ arrow() }} {{ delta() }}</vt-badge>
      }
    } @else {
      <!-- Hauteur d'un badge : les valeurs restent alignées avec ou sans variation. -->
      <div class="flex min-h-[22px] items-center justify-between gap-2">
        <span class="text-[13px] font-medium text-muted">{{ label() }}</span>
        @if (delta()) {
          <vt-badge [tone]="positive() ? 'green' : 'red'">{{ arrow() }} {{ delta() }}</vt-badge>
        }
      </div>
      <div class="flex items-end justify-between gap-3">
        <span class="font-display text-[34px] font-bold tracking-[-0.02em] text-ink">{{
          value()
        }}</span>
        @if (bars().length) {
          <span class="flex h-[34px] items-end gap-[3px]" aria-hidden="true">
            @for (height of barHeights(); track $index; let last = $last) {
              <span
                class="w-1.5 rounded-[2px]"
                [class]="last ? barTone().last : barTone().past"
                [style.height.px]="height"
              ></span>
            }
          </span>
        }
      </div>
      @if (caption()) {
        <span class="text-xs text-faint">{{ caption() }}</span>
      }
    }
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
  readonly tone = input<KpiTone>('green');
  readonly compact = input(false, { transform: booleanAttribute });
  readonly userClass = input<string>('', { alias: 'class' });

  protected readonly arrow = computed(() => ({ up: '↑', down: '↓', flat: '=' })[this.trend()]);
  protected readonly barTone = computed(() => BAR_TONES[this.tone()]);

  protected readonly hostClasses = computed(() =>
    cn(
      'flex flex-col rounded-card border border-line bg-surface',
      this.compact() ? 'gap-1.5 p-3.5' : 'gap-2.5 p-5',
      this.userClass(),
    ),
  );

  protected readonly barHeights = computed(() => {
    const values = this.bars();
    const max = Math.max(...values, 1);
    return values.map((value) => Math.max(4, Math.round((value / max) * BAR_MAX_HEIGHT)));
  });
}
