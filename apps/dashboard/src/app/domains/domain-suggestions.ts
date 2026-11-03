import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import type { DomainSuggestion } from '@weboria/shared-types';
import { Badge } from '@weboria/ui';

/**
 * Liste des noms proposés (maquette Onb4Domaine) : boutons radio, seuls les noms inclus dans
 * la formule sont sélectionnables. Contenu projeté après la liste (adresse gratuite).
 */
@Component({
  selector: 'vt-domain-suggestions',
  imports: [Badge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  template: `
    @for (item of suggestions(); track item.hostname) {
      <label
        class="flex items-center gap-3.5 border-b border-line-soft px-[18px] py-4 last:border-b-0"
        [class.cursor-pointer]="item.included"
        [class.bg-row-active]="selected() === item.hostname"
      >
        <!-- Nom et radio estompés si le nom n'est pas proposable ; le badge reste lisible. -->
        <input
          type="radio"
          class="size-[18px] shrink-0 accent-primary disabled:opacity-55"
          [name]="name()"
          [value]="item.hostname"
          [checked]="selected() === item.hostname"
          [disabled]="!item.included"
          (change)="selected.set(item.hostname)"
        />
        <span
          class="min-w-0 flex-1 text-base font-semibold [overflow-wrap:anywhere]"
          [class.opacity-55]="!item.included"
          >{{ item.hostname }}</span
        >
        @if (item.included) {
          <vt-badge tone="green">Disponible</vt-badge>
        } @else if (item.available === null) {
          <vt-badge tone="amber">À vérifier</vt-badge>
        } @else {
          <vt-badge tone="neutral">{{ item.available ? 'Non inclus' : 'Déjà pris' }}</vt-badge>
        }
        <span
          class="hidden w-40 text-right text-sm font-semibold sm:inline"
          [class]="item.included ? 'text-primary-dark' : 'text-ink-2'"
          >{{ sideLabel(item) }}</span
        >
      </label>
    }
  `,
})
export class DomainSuggestions {
  readonly suggestions = input.required<readonly DomainSuggestion[]>();
  readonly name = input('domaine');
  /** Nom sélectionné (`null` : aucun, ou autre choix hors liste). */
  readonly selected = model<string | null>(null);

  /** Colonne de droite : ce que le nom coûte, sans répéter le badge. */
  protected sideLabel(item: DomainSuggestion): string {
    if (item.included) return 'Inclus';
    if (item.available === null) return 'Réessayez';
    return item.available ? 'Hors formule' : 'Indisponible';
  }
}
