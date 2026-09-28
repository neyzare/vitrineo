import { booleanAttribute, computed, Directive, input } from '@angular/core';
import { cn } from '../core/cn';

/**
 * Filtre activable (« Source : toutes », « Filtre actif ») : `<button vtChip [selected]="…">`.
 * `aria-pressed` reflète l'état pour les lecteurs d'écran.
 */
@Directive({
  selector: 'button[vtChip]',
  host: {
    type: 'button',
    '[class]': 'classes()',
    '[attr.aria-pressed]': 'selected()',
  },
})
export class Chip {
  readonly selected = input(false, { transform: booleanAttribute });
  readonly userClass = input<string>('', { alias: 'class' });

  protected readonly classes = computed(() =>
    cn(
      "relative inline-flex h-9 shrink-0 cursor-pointer items-center gap-2 rounded-full border px-3.5 text-sm font-semibold whitespace-nowrap transition-colors max-lg:after:absolute max-lg:after:inset-x-0 max-lg:after:-inset-y-1 max-lg:after:content-['']",
      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
      this.selected()
        ? 'border-ink bg-ink text-surface'
        : 'border-field-border bg-surface text-ink-2 hover:bg-surface-hover',
      this.userClass(),
    ),
  );
}
