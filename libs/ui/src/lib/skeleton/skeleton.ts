import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { cn } from '../core/cn';

/**
 * Bloc de chargement (squelette) : réserve la place du contenu à venir. Décoratif ; la zone
 * qui charge porte `aria-busy="true"` et un texte pour les lecteurs d'écran.
 */
@Component({
  selector: 'vt-skeleton',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': 'classes()', 'aria-hidden': 'true' },
  template: ``,
})
export class Skeleton {
  readonly userClass = input<string>('', { alias: 'class' });

  protected readonly classes = computed(() =>
    cn(
      'block animate-pulse rounded-control bg-line-soft motion-reduce:animate-none',
      this.userClass(),
    ),
  );
}
