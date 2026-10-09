import { CdkDrag, type CdkDragDrop, CdkDragHandle, CdkDropList } from '@angular/cdk/drag-drop';
import { booleanAttribute, ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import {
  type ComposableSection,
  FIXED_SECTIONS,
  SECTION_LABELS,
  type Section,
} from '@vitrio/site-schema';
import { Badge, Button, Card, Select, Toggle } from '@vitrio/ui';

/** Ligne d'aide sous le nom d'une section (maquette AppMonSite). */
export function sectionHint(section: Section): string {
  switch (section.type) {
    case 'hero':
      return 'Toujours visible sur mobile';
    case 'services':
      return plural(section.items.length, 'service');
    case 'emergency':
      return 'Mise en avant de votre service d’urgence';
    case 'gallery':
      return section.items.length ? plural(section.items.length, 'photo') : 'Aucune photo';
    case 'reviews':
      return section.googleSummary
        ? 'Synchronisés chaque jour'
        : plural(section.items.length, 'avis');
    case 'area':
      return plural(section.cities.length, 'commune');
    case 'contact':
      return 'Relié à vos prospects';
    case 'legal':
      return 'Générées et tenues à jour';
  }
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count > 1 ? 's' : ''}`;
}

/**
 * Sections de la page : affichage (interrupteur) et choix de la section à modifier, toutes
 * formules. Éditeur avancé (Premium, étape 23) : ordre (glisser-déposer, ou flèches au
 * clavier), ajout et suppression. L'en-tête et les mentions légales ne se suppriment pas, ni
 * le contact quand la formule inclut les prospects.
 */
@Component({
  selector: 'vt-sections-card',
  imports: [
    CdkDropList,
    CdkDrag,
    CdkDragHandle,
    RouterLink,
    NgIcon,
    Badge,
    Button,
    Card,
    Select,
    Toggle,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <vt-card title="Sections de la page" class="gap-1">
      <ol
        cdkDropList
        [cdkDropListDisabled]="!advanced()"
        [cdkDropListSortPredicate]="canDropAt"
        class="flex flex-col"
        aria-label="Sections, dans l’ordre d’affichage"
        (cdkDropListDropped)="drop($event)"
      >
        @for (section of sections(); track section.id; let i = $index, count = $count) {
          <li
            cdkDrag
            [cdkDragDisabled]="!movable(section)"
            cdkDragLockAxis="y"
            class="group flex items-center gap-2 rounded-control border-b border-line-soft px-2 py-[11px] last:border-b-0"
            [class.bg-selection]="section.id === selectedId()"
            [class.bg-surface]="section.id !== selectedId()"
          >
            @if (advanced() && movable(section)) {
              <span
                cdkDragHandle
                class="flex cursor-grab text-neutral active:cursor-grabbing"
                title="Glisser pour déplacer"
              >
                <ng-icon name="lucideGripVertical" size="16" aria-hidden="true" />
              </span>
            } @else if (advanced()) {
              <span class="w-4" aria-hidden="true"></span>
            }
            <button
              type="button"
              class="flex min-w-0 flex-1 cursor-pointer flex-col items-start gap-0.5 rounded-control text-left focus-visible:outline-2 focus-visible:outline-primary"
              [attr.aria-pressed]="section.id === selectedId()"
              [disabled]="section.type === 'legal'"
              (click)="selected.emit(section.id)"
            >
              <span class="flex items-center gap-1.5">
                <span
                  class="text-[13px] font-semibold"
                  [class.text-ink]="section.enabled"
                  [class.text-faint]="!section.enabled"
                  >{{ label(section) }}</span
                >
                @if (section.type === 'legal') {
                  <vt-badge tone="neutral">Auto</vt-badge>
                }
              </span>
              <span class="text-xs text-faint">{{ hint(section) }}</span>
            </button>
            @if (advanced() && movable(section)) {
              <span
                class="flex gap-0.5 opacity-100 lg:opacity-0 lg:group-focus-within:opacity-100 lg:group-hover:opacity-100"
              >
                <button
                  vtButton
                  variant="ghost"
                  size="icon-sm"
                  [attr.aria-label]="'Monter ' + label(section)"
                  [disabled]="i <= 1"
                  (click)="moved.emit({ from: i, to: i - 1 })"
                >
                  <ng-icon name="lucideArrowUp" size="14" aria-hidden="true" />
                </button>
                <button
                  vtButton
                  variant="ghost"
                  size="icon-sm"
                  [attr.aria-label]="'Descendre ' + label(section)"
                  [disabled]="i >= count - 2"
                  (click)="moved.emit({ from: i, to: i + 1 })"
                >
                  <ng-icon name="lucideArrowDown" size="14" aria-hidden="true" />
                </button>
                @if (removable(section)) {
                  <button
                    vtButton
                    variant="ghost"
                    size="icon-sm"
                    [attr.aria-label]="'Supprimer ' + label(section)"
                    (click)="remove(section)"
                  >
                    <ng-icon name="lucideTrash2" size="14" aria-hidden="true" />
                  </button>
                }
              </span>
            }
            <vt-toggle
              [checked]="section.enabled"
              [disabled]="section.type === 'legal'"
              [aria-label]="'Afficher ' + label(section)"
              (checkedChange)="toggled.emit({ id: section.id, enabled: $event })"
            />
          </li>
        }
      </ol>
      @if (advanced()) {
        @if (addable().length) {
          <div class="mt-2 flex items-center gap-2 border-t border-line-soft pt-3">
            <label for="section-add" class="sr-only">Section à ajouter</label>
            <select vtSelect id="section-add" class="flex-1" #addSelect>
              @for (type of addable(); track type) {
                <option [value]="type">{{ labels[type] }}</option>
              }
            </select>
            <button
              vtButton
              variant="secondary"
              size="sm"
              (click)="added.emit($any(addSelect.value))"
            >
              <ng-icon name="lucidePlus" size="14" aria-hidden="true" />
              Ajouter
            </button>
          </div>
        }
      } @else {
        <p class="mt-2 border-t border-line-soft pt-3 text-xs text-muted">
          Réorganiser, ajouter ou supprimer des sections :
          <a routerLink="/abonnement" class="font-semibold text-primary hover:text-primary-dark"
            >formule Premium</a
          >.
        </p>
      }
    </vt-card>
  `,
})
export class SectionsCard {
  readonly sections = input.required<readonly Section[]>();
  readonly selectedId = input<string | null>(null);
  /** Éditeur avancé (droit `advancedEditor`). */
  readonly advanced = input(false, { transform: booleanAttribute });
  /** La formule inclut les prospects : le contact est obligatoire. */
  readonly leads = input(false, { transform: booleanAttribute });
  readonly addable = input<readonly ComposableSection[]>([]);

  readonly selected = output<string>();
  readonly moved = output<{ from: number; to: number }>();
  readonly toggled = output<{ id: string; enabled: boolean }>();
  readonly removed = output<string>();
  readonly added = output<ComposableSection>();

  protected readonly labels = SECTION_LABELS;

  /** L'en-tête reste en haut et les mentions légales en bas (vérifié aussi par l'API). */
  protected movable(section: Section): boolean {
    return !FIXED_SECTIONS.includes(section.type);
  }

  /** Glisser-déposer : jamais au-dessus de l'en-tête ni sous les mentions légales. */
  protected readonly canDropAt = (index: number): boolean =>
    index > 0 && index < this.sections().length - 1;

  protected removable(section: Section): boolean {
    return !FIXED_SECTIONS.includes(section.type) && !(this.leads() && section.type === 'contact');
  }

  protected remove(section: Section): void {
    const message = `Supprimer « ${this.label(section)} » ? Ses textes et photos seront retirés du brouillon (les versions publiées restent dans l’historique).`;
    if (window.confirm(message)) this.removed.emit(section.id);
  }

  protected label(section: Section): string {
    return SECTION_LABELS[section.type];
  }

  protected hint(section: Section): string {
    return sectionHint(section);
  }

  protected drop(event: CdkDragDrop<unknown>): void {
    if (event.previousIndex !== event.currentIndex) {
      this.moved.emit({ from: event.previousIndex, to: event.currentIndex });
    }
  }
}
