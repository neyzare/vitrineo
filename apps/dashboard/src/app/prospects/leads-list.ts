import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { type LeadListItem, leadSourceLabel } from '@weboria/shared-types';
import {
  Avatar,
  Button,
  DataTable,
  DataTableCell,
  type DataTableColumn,
  StatusBadge,
} from '@weboria/ui';
import { formatInteger, formatReceivedShort } from '../core/format';
import { formatAmount } from './lead-format';
import { ProspectsState } from './prospects-state';

/**
 * Vue liste : tableau sur grand écran (maquette AppProspectsListe), cartes sur mobile
 * (maquette MobileProspects). Une ligne ouvre la fiche (route enfant) sans perdre les filtres.
 */
@Component({
  selector: 'vt-leads-list',
  imports: [NgTemplateOutlet, RouterLink, Avatar, Button, DataTable, DataTableCell, StatusBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @if (isDesktop()) {
      <vt-data-table
        caption="Prospects"
        clickable
        [columns]="columns"
        [rows]="leads()"
        [trackBy]="trackById"
        [activeRow]="isActive"
        emptyLabel="Aucun prospect ne correspond à ces filtres."
        (rowClick)="open($event)"
      >
        <ng-template vtCell="name" [vtCellRows]="leads()" let-lead>
          <span class="flex items-center gap-2.5">
            <vt-avatar [name]="lead.name" size="sm" />
            <span class="flex min-w-0 flex-col gap-0.5">
              <span class="truncate text-[13px] font-semibold text-ink">{{ lead.name }}</span>
              <span class="truncate text-xs text-muted">{{ lead.subject }}</span>
            </span>
          </span>
        </ng-template>
        <ng-template vtCell="source" [vtCellRows]="leads()" let-lead>
          <span class="text-xs text-ink-2">{{ source(lead) }}</span>
        </ng-template>
        <ng-template vtCell="status" [vtCellRows]="leads()" let-lead>
          <vt-status-badge [status]="lead.status" />
        </ng-template>
        <ng-template vtCell="amount" [vtCellRows]="leads()" let-lead>
          @if (lead.amountCents !== null) {
            <span class="font-semibold text-ink">{{ amount(lead.amountCents) }}</span>
          } @else {
            <span class="font-semibold text-neutral" aria-hidden="true">-</span>
            <span class="sr-only">Pas de montant</span>
          }
        </ng-template>
        <div tableFooter class="flex items-center gap-2 border-t border-line-soft px-4 py-3">
          <ng-container [ngTemplateOutlet]="pager" />
        </div>
      </vt-data-table>
    } @else {
      <ul class="flex flex-col gap-2.5">
        @for (lead of leads(); track lead.id) {
          <li>
            <a
              class="flex gap-3 rounded-card border border-line bg-surface p-3 text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              [routerLink]="['/prospects', lead.id]"
              queryParamsHandling="preserve"
            >
              <vt-avatar [name]="lead.name" size="xl" />
              <span class="flex min-w-0 flex-1 flex-col gap-[3px]">
                <span class="flex items-center justify-between gap-2">
                  <span class="truncate text-[15px] font-semibold">{{ lead.name }}</span>
                  <span class="shrink-0 text-xs text-faint">{{ received(lead) }}</span>
                </span>
                <span class="truncate text-[13px] text-muted">{{ lead.subject }}</span>
                <span><vt-status-badge [status]="lead.status" /></span>
              </span>
            </a>
          </li>
        } @empty {
          <li
            class="rounded-card border border-line bg-surface px-4 py-8 text-center text-sm text-muted"
          >
            Aucun prospect ne correspond à ces filtres.
          </li>
        }
      </ul>
      @if (pageCount() > 1) {
        <div class="mt-3 flex items-center gap-2">
          <ng-container [ngTemplateOutlet]="pager" />
        </div>
      }
    }

    <ng-template #pager>
      <span class="flex-1 text-xs text-muted" aria-live="polite">{{ rangeLabel() }}</span>
      <button
        vtButton
        variant="secondary"
        size="sm"
        class="max-lg:min-h-11"
        [disabled]="page() <= 1"
        (click)="goTo(page() - 1)"
      >
        Précédent
      </button>
      <button
        vtButton
        variant="secondary"
        size="sm"
        class="max-lg:min-h-11"
        [disabled]="page() >= pageCount()"
        (click)="goTo(page() + 1)"
      >
        Suivant
      </button>
    </ng-template>
  `,
})
export class LeadsList {
  private readonly state = inject(ProspectsState);
  private readonly router = inject(Router);

  /** Prospect ouvert dans la fiche, mis en avant dans le tableau. */
  readonly activeId = input<string | null>(null);

  protected readonly isDesktop = this.state.isDesktop;
  protected readonly data = this.state.listData;
  protected readonly leads = computed(() => this.data()?.items ?? []);
  protected readonly page = computed(() => this.data()?.page ?? 1);
  protected readonly pageCount = computed(() => {
    const data = this.data();
    return data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  });
  protected readonly rangeLabel = computed(() => {
    const data = this.data();
    if (!data || data.total === 0) return '';
    const first = (data.page - 1) * data.pageSize + 1;
    const last = first + data.items.length - 1;
    const total = formatInteger(data.total);
    return `${first} à ${last} sur ${total} prospect${data.total > 1 ? 's' : ''}`;
  });

  protected readonly columns: readonly DataTableColumn<LeadListItem>[] = [
    { key: 'name', header: 'Prospect' },
    { key: 'source', header: 'Source', width: '150px' },
    { key: 'status', header: 'Statut', width: '130px' },
    { key: 'amount', header: 'Montant', width: '100px', align: 'right' },
  ];

  protected readonly trackById = (lead: LeadListItem) => lead.id;
  protected readonly isActive = (lead: LeadListItem) => lead.id === this.activeId();

  protected open(lead: LeadListItem): void {
    void this.router.navigate(['/prospects', lead.id], { queryParamsHandling: 'preserve' });
  }

  protected goTo(page: number): void {
    this.state.setFilters({ page });
  }

  protected source(lead: LeadListItem): string {
    return leadSourceLabel(lead.channel, lead.trafficSource);
  }

  protected amount(cents: number): string {
    return formatAmount(cents);
  }

  protected received(lead: LeadListItem): string {
    return formatReceivedShort(lead.receivedAt);
  }
}
