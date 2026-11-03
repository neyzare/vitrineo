import { CdkDrag, type CdkDragDrop, CdkDropList, CdkDropListGroup } from '@angular/cdk/drag-drop';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  linkedSignal,
  output,
  signal,
  computed,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import {
  LEAD_STATUS_LABELS,
  type LeadBoardColumn,
  type LeadListItem,
  type LeadStatus,
} from '@weboria/shared-types';
import { Badge, Button, ProspectCard, TONE_SOLID } from '@weboria/ui';
import { formatReceivedShort } from '../core/format';
import { SiteContext } from '../core/site/site-context';
import { cardFooter, formatAmount, STATUS_TONES } from './lead-format';
import { leadShortSource } from './lead-labels';
import { LeadsApi } from './leads-api';
import { ProspectsState } from './prospects-state';

/**
 * Déplace un prospect vers une autre colonne (mise à jour optimiste du kanban) : il quitte sa
 * colonne, entre dans la nouvelle à `index`, et les totaux suivent.
 */
export function moveLead(
  columns: readonly LeadBoardColumn[],
  leadId: string,
  to: LeadStatus,
  index: number,
  now = new Date(),
): LeadBoardColumn[] {
  const lead = columns.flatMap((column) => column.items).find((item) => item.id === leadId);
  if (!lead || lead.status === to) return [...columns];
  const moved: LeadListItem = { ...lead, status: to, statusChangedAt: now.toISOString() };
  return columns.map((column) => {
    if (column.status === lead.status) {
      return {
        ...column,
        total: column.total - 1,
        items: column.items.filter((item) => item.id !== leadId),
      };
    }
    if (column.status === to) {
      const items = [...column.items];
      items.splice(Math.min(index, items.length), 0, moved);
      return { ...column, total: column.total + 1, items };
    }
    return column;
  });
}

/**
 * Vue kanban (maquette AppProspects) : une colonne par statut. Glisser une carte change son
 * statut, tout de suite à l'écran, puis côté serveur ; en cas d'échec, la carte revient à sa
 * place et un message l'explique. Au clavier, le statut se change depuis la fiche.
 */
@Component({
  selector: 'vt-leads-board',
  imports: [CdkDropListGroup, CdkDropList, CdkDrag, NgIcon, Badge, Button, ProspectCard],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <p class="sr-only">
      Glissez une carte dans une autre colonne pour changer son statut, ou ouvrez la fiche pour le
      modifier au clavier.
    </p>
    <div class="sr-only" aria-live="polite">{{ announcement() }}</div>
    @if (error()) {
      <p
        class="mb-3 rounded-tile border border-badge-red bg-danger-soft px-3.5 py-2.5 text-[13px] text-danger-ink"
        role="alert"
      >
        {{ error() }}
      </p>
    }
    <div class="flex items-start gap-3" cdkDropListGroup>
      @for (column of visibleColumns(); track column.status) {
        <section
          class="flex min-w-0 flex-1 flex-col gap-2.5 rounded-card bg-segment p-2.5"
          [attr.aria-labelledby]="'column-' + column.status"
        >
          <header class="flex items-center gap-2 px-1 pt-1 pb-0.5">
            <span
              class="size-2 shrink-0 rounded-full"
              [class]="dot(column.status)"
              aria-hidden="true"
            ></span>
            <h2 class="text-[13px] font-semibold text-ink" [id]="'column-' + column.status">
              {{ labels[column.status] }}
            </h2>
            <vt-badge>{{ column.total }}</vt-badge>
            <span class="flex-1"></span>
            <button
              vtButton
              variant="ghost"
              size="icon-sm"
              class="size-7"
              [attr.aria-label]="'Ajouter dans ' + labels[column.status]"
              (click)="add.emit(column.status)"
            >
              <ng-icon name="lucidePlus" size="16" aria-hidden="true" />
            </button>
          </header>
          <ul
            class="flex min-h-24 flex-col gap-2.5"
            cdkDropList
            [cdkDropListData]="column.status"
            (cdkDropListDropped)="drop($event)"
          >
            @for (lead of column.items; track lead.id) {
              <li cdkDrag [cdkDragData]="lead" class="cursor-grab list-none active:cursor-grabbing">
                <vt-prospect-card
                  [name]="lead.name"
                  [subject]="lead.subject"
                  [status]="lead.status"
                  [dateLabel]="receivedLabel(lead)"
                  [sourceLabel]="source(lead)"
                  [tag]="lead.isUrgent ? 'Urgent' : undefined"
                  [amountLabel]="amount(lead)"
                  [footer]="footer(lead)?.text"
                  [footerTone]="footer(lead)?.tone"
                  (open)="open(lead)"
                />
              </li>
            } @empty {
              <li class="list-none px-2 py-6 text-center text-xs text-faint">Aucun prospect</li>
            }
          </ul>
          @if (column.total > column.items.length) {
            <button
              type="button"
              class="cursor-pointer rounded-control p-1.5 text-center text-xs font-medium text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-primary"
              (click)="showAll(column.status)"
            >
              {{ column.total - column.items.length }} autres
              <span class="sr-only">dans {{ labels[column.status] }}, voir la liste</span>
            </button>
          }
        </section>
      }
    </div>
  `,
})
export class LeadsBoard {
  private readonly state = inject(ProspectsState);
  private readonly api = inject(LeadsApi);
  private readonly site = inject(SiteContext);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  /** « + » d'une colonne : ajout d'un prospect avec ce statut. */
  readonly add = output<LeadStatus>();

  protected readonly labels = LEAD_STATUS_LABELS;
  protected readonly announcement = signal('');
  protected readonly error = signal('');

  /** Colonnes affichées : celles du serveur, modifiées localement pendant un déplacement. */
  protected readonly columns = linkedSignal(() => this.state.boardData()?.columns ?? []);
  protected readonly visibleColumns = computed(() => {
    const status = this.state.filters().status;
    return this.columns().filter((column) => !status || column.status === status);
  });

  protected drop(event: CdkDragDrop<LeadStatus, LeadStatus, LeadListItem>): void {
    const lead = event.item.data;
    const to = event.container.data;
    const siteId = this.site.siteId();
    if (event.previousContainer === event.container || !siteId) return;

    const from = lead.status;
    const fromIndex = event.previousIndex;
    this.columns.update((columns) => moveLead(columns, lead.id, to, event.currentIndex));
    this.error.set('');
    this.api
      .update(siteId, lead.id, { status: to })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.announcement.set(`${lead.name} : ${LEAD_STATUS_LABELS[to]}.`);
          this.state.refresh();
        },
        error: () => {
          // Seule cette carte revient en arrière : les autres déplacements, peut-être déjà
          // enregistrés entre-temps, sont conservés. Le rechargement remet tout d'accord.
          this.columns.update((columns) => moveLead(columns, lead.id, from, fromIndex));
          this.error.set(
            `Le statut de ${lead.name} n’a pas pu être changé. Vérifiez votre connexion, puis réessayez.`,
          );
          this.state.refresh();
        },
      });
  }

  protected open(lead: LeadListItem): void {
    void this.router.navigate(['/prospects', lead.id], { queryParamsHandling: 'preserve' });
  }

  protected showAll(status: LeadStatus): void {
    this.state.setFilters({ view: 'liste', status });
  }

  protected dot(status: LeadStatus): string {
    return TONE_SOLID[STATUS_TONES[status]];
  }

  protected receivedLabel(lead: LeadListItem): string {
    return formatReceivedShort(lead.receivedAt);
  }

  protected source(lead: LeadListItem): string {
    return leadShortSource(lead.channel, lead.trafficSource);
  }

  protected amount(lead: LeadListItem): string | undefined {
    return lead.amountCents !== null && lead.status !== 'LOST'
      ? formatAmount(lead.amountCents)
      : undefined;
  }

  protected footer(lead: LeadListItem) {
    return cardFooter(lead);
  }
}
