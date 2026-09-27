import { NgTemplateOutlet } from '@angular/common';
import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  contentChildren,
  Directive,
  inject,
  input,
  output,
  TemplateRef,
} from '@angular/core';

export interface DataTableColumn<T> {
  key: string;
  header: string;
  /** Largeur CSS (`120px`) ; sans largeur, la colonne prend la place restante. */
  width?: string;
  align?: 'left' | 'right';
  /** Valeur affichée quand aucun template `vtCell` n'est fourni pour cette colonne. */
  value?: (row: T) => string | number | null | undefined;
}

export interface DataTableCellContext<T> {
  $implicit: T;
}

/**
 * Template d'une cellule. `vtCellRows` (les mêmes lignes que le tableau) sert seulement à
 * typer `let-row` :
 *
 *   <ng-template vtCell="status" [vtCellRows]="leads" let-lead>…</ng-template>
 */
@Directive({ selector: 'ng-template[vtCell]' })
export class DataTableCell<T = unknown> {
  readonly key = input.required<string>({ alias: 'vtCell' });
  readonly rows = input<readonly T[]>([], { alias: 'vtCellRows' });
  readonly template = inject<TemplateRef<DataTableCellContext<T>>>(TemplateRef);

  static ngTemplateContextGuard<T>(
    _dir: DataTableCell<T>,
    // Paramètre requis par la signature d'un garde de type de template Angular.
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    _context: unknown,
  ): _context is DataTableCellContext<T> {
    return true;
  }
}

/**
 * Tableau (maquette Prospects en liste) : vrai `<table>` pour les lecteurs d'écran, en-tête
 * sur fond clair, lignes cliquables (`rowClick`, aussi au clavier), pied projeté
 * (`[tableFooter]`, pagination). Sur mobile, le tableau défile horizontalement.
 */
@Component({
  selector: 'vt-data-table',
  imports: [NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block overflow-hidden rounded-card border border-line bg-surface' },
  template: `
    <div
      class="overflow-x-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
      role="region"
      tabindex="0"
      [attr.aria-label]="caption() ?? 'Tableau'"
    >
      <table class="w-full border-collapse text-left">
        @if (caption()) {
          <caption class="sr-only">
            {{
              caption()
            }}
          </caption>
        }
        <thead class="bg-background">
          <tr>
            @for (column of columns(); track column.key) {
              <th
                scope="col"
                class="border-b border-line-soft px-4 py-3 text-xs font-semibold whitespace-nowrap text-faint"
                [class.text-right]="column.align === 'right'"
                [style.width]="column.width"
              >
                {{ column.header }}
              </th>
            }
          </tr>
        </thead>
        <tbody>
          @for (row of rows(); track trackBy()(row, $index)) {
            <tr
              [class]="rowClass(row)"
              [attr.aria-current]="activeRow()?.(row) ? 'true' : null"
              [attr.tabindex]="clickable() ? 0 : null"
              (click)="activate($event, row)"
              (keydown.enter)="activate($event, row)"
              (keydown.space)="activate($event, row)"
            >
              @for (column of columns(); track column.key) {
                <td
                  class="px-4 py-3 align-middle text-[13px] text-ink"
                  [class.text-right]="column.align === 'right'"
                >
                  @if (cellTemplates().get(column.key); as template) {
                    <ng-container
                      [ngTemplateOutlet]="template"
                      [ngTemplateOutletContext]="{ $implicit: row }"
                    />
                  } @else {
                    {{ column.value?.(row) ?? '' }}
                  }
                </td>
              }
            </tr>
          } @empty {
            <tr>
              <td
                class="px-4 py-8 text-center text-sm text-muted"
                [attr.colspan]="columns().length"
              >
                {{ emptyLabel() }}
              </td>
            </tr>
          }
        </tbody>
      </table>
    </div>
    <ng-content select="[tableFooter]" />
  `,
})
export class DataTable<T> {
  readonly columns = input.required<readonly DataTableColumn<T>[]>();
  readonly rows = input.required<readonly T[]>();
  readonly trackBy = input<(row: T, index: number) => unknown>((_row, index) => index);
  readonly caption = input<string>();
  readonly emptyLabel = input('Aucun élément.');
  readonly clickable = input(false, { transform: booleanAttribute });
  /** Ligne mise en avant (élément ouvert à côté du tableau), annoncée par `aria-current`. */
  readonly activeRow = input<(row: T) => boolean>();

  readonly rowClick = output<T>();

  protected readonly rowClasses = computed(() =>
    this.clickable()
      ? 'cursor-pointer border-b border-line-soft last:border-b-0 hover:bg-surface-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary'
      : 'border-b border-line-soft last:border-b-0',
  );

  protected rowClass(row: T): string {
    return this.activeRow()?.(row)
      ? `${this.rowClasses()} bg-row-active shadow-[inset_3px_0_0_var(--color-primary)]`
      : this.rowClasses();
  }

  /**
   * Active une ligne (clic, Entrée, Espace), sauf si l'événement vient d'un élément
   * interactif d'une cellule (bouton « Appeler », lien…) : il garde alors sa propre action.
   */
  protected activate(event: Event, row: T): void {
    if (!this.clickable()) return;
    const target = event.target as Element | null;
    const interactive = target?.closest(
      'a, button, input, select, textarea, label, [role="button"]',
    );
    if (interactive && interactive !== event.currentTarget) return;
    if (event instanceof KeyboardEvent) event.preventDefault();
    this.rowClick.emit(row);
  }

  private readonly cells = contentChildren<DataTableCell<T>>(DataTableCell);
  protected readonly cellTemplates = computed(
    () => new Map(this.cells().map((cell) => [cell.key(), cell.template])),
  );
}
