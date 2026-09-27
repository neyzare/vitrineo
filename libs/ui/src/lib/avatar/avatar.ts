import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { cn } from '../core/cn';

export type AvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';

const SIZES: Readonly<Record<AvatarSize, string>> = {
  xs: 'size-7 text-[11px]',
  sm: 'size-8 text-xs',
  md: 'size-[34px] text-[13px]',
  lg: 'size-9 text-sm',
  xl: 'size-10 text-[15px]',
  '2xl': 'size-14 text-[21px]',
};

/** Couleurs des initiales, choisies de façon stable à partir du nom. */
const COLORS = [
  'bg-status-quote',
  'bg-status-new',
  'bg-ink-2',
  'bg-avatar-amber',
  'bg-primary',
] as const;

/** Initiales (2 lettres) d'un nom : « Camille Moreau » → « CM », « Plomberie » → « PL ». */
export function initials(name: string): string {
  const words = name
    .trim()
    .split(/[\s-]+/)
    .filter(Boolean);
  const letters =
    words.length > 1
      ? `${words[0]?.charAt(0) ?? ''}${words[words.length - 1]?.charAt(0) ?? ''}`
      : (words[0] ?? '').slice(0, 2);
  return letters.toLocaleUpperCase('fr-FR');
}

/**
 * Pastille d'initiales. Décorative par défaut (le nom est affiché à côté) ; sinon
 * `decorative="false"` l'annonce avec le nom complet.
 */
@Component({
  selector: 'vt-avatar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class]': 'classes()',
    '[attr.aria-hidden]': 'decorative() || null',
    '[attr.role]': 'decorative() ? null : "img"',
    '[attr.aria-label]': 'decorative() ? null : name()',
  },
  template: `{{ letters() }}`,
})
export class Avatar {
  readonly name = input.required<string>();
  readonly size = input<AvatarSize>('md');
  /** Classe de fond imposée (ex. `bg-avatar-amber`) ; sinon déduite du nom. */
  readonly color = input<string>();
  readonly decorative = input(true, { transform: booleanAttribute });

  protected readonly letters = computed(() => initials(this.name()));

  protected readonly classes = computed(() => {
    const name = this.name();
    const hash = [...name].reduce((sum, char) => sum + char.charCodeAt(0), 0);
    return cn(
      'inline-flex shrink-0 items-center justify-center rounded-full font-bold text-surface select-none',
      SIZES[this.size()],
      this.color() ?? COLORS[hash % COLORS.length],
    );
  });
}
