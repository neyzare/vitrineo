import { CdkDrag, type CdkDragDrop, CdkDragHandle, CdkDropList } from '@angular/cdk/drag-drop';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { NgIcon } from '@ng-icons/core';
import { SECTION_LABELS, type Section } from '@vitrio/site-schema';
import { Badge, Button, Card, Toggle } from '@vitrio/ui';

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
 * Sections de la page : ordre (glisser-déposer, ou flèches au clavier), affichage (interrupteur)
 * et choix de la section à modifier. Les mentions légales sont obligatoires (toujours affichées).
 */
@Component({
  selector: 'vt-sections-card',
  imports: [CdkDropList, CdkDrag, CdkDragHandle, NgIcon, Badge, Button, Card, Toggle],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <vt-card title="Sections de la page" class="gap-1">
      <ol
        cdkDropList
        class="flex flex-col"
        aria-label="Sections, dans l’ordre d’affichage"
        (cdkDropListDropped)="drop($event)"
      >
        @for (section of sections(); track section.id; let i = $index, last = $last) {
          <li
            cdkDrag
            cdkDragLockAxis="y"
            class="group flex items-center gap-2 rounded-control border-b border-line-soft px-2 py-[11px] last:border-b-0"
            [class.bg-selection]="section.id === selectedId()"
            [class.bg-surface]="section.id !== selectedId()"
          >
            <span
              cdkDragHandle
              class="flex cursor-grab text-neutral active:cursor-grabbing"
              title="Glisser pour déplacer"
            >
              <ng-icon name="lucideGripVertical" size="16" aria-hidden="true" />
            </span>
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
            @if (section.type !== 'legal') {
              <span
                class="flex gap-0.5 opacity-100 lg:opacity-0 lg:group-focus-within:opacity-100 lg:group-hover:opacity-100"
              >
                <button
                  vtButton
                  variant="ghost"
                  size="icon-sm"
                  [attr.aria-label]="'Monter ' + label(section)"
                  [disabled]="i === 0"
                  (click)="moved.emit({ from: i, to: i - 1 })"
                >
                  <ng-icon name="lucideArrowUp" size="14" aria-hidden="true" />
                </button>
                <button
                  vtButton
                  variant="ghost"
                  size="icon-sm"
                  [attr.aria-label]="'Descendre ' + label(section)"
                  [disabled]="last"
                  (click)="moved.emit({ from: i, to: i + 1 })"
                >
                  <ng-icon name="lucideArrowDown" size="14" aria-hidden="true" />
                </button>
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
    </vt-card>
  `,
})
export class SectionsCard {
  readonly sections = input.required<readonly Section[]>();
  readonly selectedId = input<string | null>(null);

  readonly selected = output<string>();
  readonly moved = output<{ from: number; to: number }>();
  readonly toggled = output<{ id: string; enabled: boolean }>();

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
