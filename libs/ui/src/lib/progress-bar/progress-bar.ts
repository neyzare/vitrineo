import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  numberAttribute,
} from '@angular/core';
import { BrnProgress, BrnProgressIndicator } from '@spartan-ng/brain/progress';
import { type Tone, TONE_SOLID } from '../core/tone';

/**
 * Barre de progression (entonnoir, quotas), construite sur `BrnProgress` de spartan :
 * `role="progressbar"` et valeurs ARIA. Toujours donner un `aria-label`.
 */
@Component({
  selector: 'vt-progress-bar',
  imports: [BrnProgress, BrnProgressIndicator],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block', '[attr.aria-label]': 'null' },
  template: `
    <brn-progress
      class="flex h-2 w-full overflow-hidden rounded-[4px] bg-line-soft"
      [value]="value()"
      [max]="max()"
      [attr.aria-label]="ariaLabel()"
    >
      <brn-progress-indicator
        class="block h-full rounded-[4px] transition-[width]"
        [class]="toneClass()"
        [style.width.%]="percent()"
      />
    </brn-progress>
  `,
})
export class ProgressBar {
  readonly value = input.required({ transform: numberAttribute });
  readonly max = input(100, { transform: numberAttribute });
  readonly tone = input<Tone>('green');
  readonly ariaLabel = input.required<string>({ alias: 'aria-label' });

  protected readonly percent = computed(() =>
    Math.min(100, Math.max(0, (this.value() / (this.max() || 1)) * 100)),
  );
  protected readonly toneClass = computed(() => TONE_SOLID[this.tone()]);
}

export interface StackedBarSegment {
  label: string;
  value: number;
  tone: Tone;
}

/**
 * Répartition en une barre (« Appareils utilisés » : téléphone 71 %, ordinateur 24 %…),
 * avec sa légende. La légende porte l'information pour les lecteurs d'écran.
 */
@Component({
  selector: 'vt-stacked-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-3.5' },
  template: `
    <span class="flex h-3.5 gap-[3px]" aria-hidden="true">
      @for (segment of segments(); track segment.label) {
        <i
          class="block h-full rounded-[4px]"
          [class]="tone(segment)"
          [style.width.%]="share(segment)"
        ></i>
      }
    </span>
    <ul class="flex flex-col gap-3.5">
      @for (segment of segments(); track segment.label) {
        <li class="flex items-center gap-2">
          <span
            class="size-2.5 shrink-0 rounded-full"
            [class]="tone(segment)"
            aria-hidden="true"
          ></span>
          <span class="flex-1 text-[13px] text-ink-2">{{ segment.label }}</span>
          <span class="text-[13px] font-semibold text-ink">{{ share(segment) }} %</span>
        </li>
      }
    </ul>
  `,
})
export class StackedBar {
  readonly segments = input.required<readonly StackedBarSegment[]>();

  private readonly total = computed(() =>
    this.segments().reduce((sum, segment) => sum + segment.value, 0),
  );

  /** Parts en pourcentage, arrondies de façon que leur somme fasse exactement 100. */
  private readonly shares = computed(() => {
    const raw = this.segments().map((segment) => (segment.value / (this.total() || 1)) * 100);
    const result = raw.map(Math.floor);
    let rest = 100 - result.reduce((sum, value) => sum + value, 0);
    const order = raw
      .map((value, index) => ({ index, remainder: value - Math.floor(value) }))
      .sort((a, b) => b.remainder - a.remainder);
    for (const { index } of order) {
      if (rest-- <= 0 || this.total() === 0) break;
      result[index] = (result[index] ?? 0) + 1;
    }
    return new Map(this.segments().map((segment, index) => [segment, result[index] ?? 0]));
  });

  protected share(segment: StackedBarSegment): number {
    return this.shares().get(segment) ?? 0;
  }

  protected tone(segment: StackedBarSegment): string {
    return TONE_SOLID[segment.tone];
  }
}
