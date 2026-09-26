import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
  model,
  output,
} from '@angular/core';
import { NgIcon } from '@ng-icons/core';
import { Button } from '../button/button';

/**
 * Barre du haut du dashboard : bouton de menu (mobile), recherche, actions projetées
 * (« Voir mon site », notifications…).
 */
@Component({
  selector: 'vt-top-bar',
  imports: [NgIcon, Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex items-center gap-3' },
  template: `
    @if (showMenuButton()) {
      <button
        vtButton
        variant="secondary"
        size="icon-sm"
        aria-label="Ouvrir le menu"
        [attr.aria-expanded]="menuExpanded()"
        [attr.aria-controls]="menuControls()"
        (click)="menuClick.emit()"
        class="lg:hidden"
      >
        <ng-icon name="lucideMenu" size="18" />
      </button>
    }
    <div role="search" class="w-full max-w-[340px]">
      <label
        class="flex h-10 w-full items-center gap-2 rounded-field border border-field-border bg-surface px-3 text-faint focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-primary"
      >
        <ng-icon name="lucideSearch" size="16" aria-hidden="true" />
        <input
          type="search"
          class="min-w-0 flex-1 bg-transparent font-sans text-sm text-ink outline-none placeholder:text-faint"
          [attr.aria-label]="searchLabel()"
          [placeholder]="searchPlaceholder()"
          [value]="query()"
          (input)="onInput($event)"
        />
      </label>
    </div>
    <span class="flex-1"></span>
    <ng-content />
  `,
})
export class TopBar {
  readonly query = model('');
  readonly searchPlaceholder = input('Rechercher un prospect, une page…');
  readonly searchLabel = input('Rechercher');
  readonly showMenuButton = input(true, { transform: booleanAttribute });
  /** État du menu mobile, pour `aria-expanded` sur le bouton. */
  readonly menuExpanded = input(false, { transform: booleanAttribute });
  /** Id du panneau de menu, pour `aria-controls`. */
  readonly menuControls = input<string>();
  readonly menuClick = output<void>();

  protected onInput(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }
}
