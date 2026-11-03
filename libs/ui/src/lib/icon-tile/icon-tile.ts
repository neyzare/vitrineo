import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { NgIcon } from '@ng-icons/core';
import { cn } from '../core/cn';
import type { WeboriaIconName } from '../core/icons';

export type IconTileTone =
  | 'primary'
  | 'primary-soft'
  | 'amber'
  | 'amber-soft'
  | 'blue'
  | 'violet'
  | 'red'
  | 'neutral'
  | 'dark';
export type IconTileSize = 'sm' | 'md' | 'lg';

const TONES: Readonly<Record<IconTileTone, string>> = {
  primary: 'bg-primary text-surface',
  'primary-soft': 'bg-primary-soft text-primary-dark',
  amber: 'bg-status-callback text-surface',
  'amber-soft': 'bg-accent-soft text-badge-amber-ink',
  blue: 'bg-badge-blue text-badge-blue-ink',
  violet: 'bg-badge-violet text-badge-violet-ink',
  red: 'bg-badge-red text-badge-red-ink',
  neutral: 'bg-badge-neutral text-ink-2',
  dark: 'bg-ink text-surface',
};

const SIZES: Readonly<Record<IconTileSize, { box: string; icon: string }>> = {
  sm: { box: 'size-8 rounded-control', icon: '16' },
  md: { box: 'size-[34px] rounded-field', icon: '18' },
  lg: { box: 'size-11 rounded-tile', icon: '22' },
};

/** Icône dans un carré arrondi coloré (bandeau d'alerte, conseils, onboarding). Décorative. */
@Component({
  selector: 'vt-icon-tile',
  imports: [NgIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': 'classes()', 'aria-hidden': 'true' },
  template: `<ng-icon [name]="icon()" [size]="iconSize()" />`,
})
export class IconTile {
  /** Nom d'une icône de WEBORIA_ICONS (ex. `lucideTriangleAlert`). */
  readonly icon = input.required<WeboriaIconName>();
  readonly tone = input<IconTileTone>('primary-soft');
  readonly size = input<IconTileSize>('md');

  protected readonly iconSize = computed(() => SIZES[this.size()].icon);
  protected readonly classes = computed(() =>
    cn(
      'inline-flex shrink-0 items-center justify-center',
      SIZES[this.size()].box,
      TONES[this.tone()],
    ),
  );
}
