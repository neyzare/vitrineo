import { NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse, httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import type { LeadDetail as LeadDetailData } from '@weboria/shared-types';
import {
  Button,
  Card,
  Drawer,
  DrawerActions,
  DrawerContent,
  EmptyState,
  Skeleton,
} from '@weboria/ui';
import { ShellChrome } from '../core/layout/shell-chrome';
import { SiteContext } from '../core/site/site-context';
import { LeadDetail } from './lead-detail';
import { ProspectsState } from './prospects-state';

/**
 * Route `/prospects/:leadId` : charge la fiche et l'affiche dans un tiroir sur grand écran
 * (au-dessus de la liste ou du kanban), en pleine page sur mobile. Fermer revient à l'écran
 * Prospects avec les mêmes filtres.
 */
@Component({
  selector: 'vt-lead-page',
  imports: [
    NgTemplateOutlet,
    RouterLink,
    NgIcon,
    Button,
    Card,
    Drawer,
    DrawerActions,
    DrawerContent,
    EmptyState,
    Skeleton,
    LeadDetail,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': 'isDesktop() ? "contents" : "flex flex-col gap-4 pb-24"' },
  template: `
    @if (isDesktop()) {
      <vt-drawer title="Fiche prospect" [open]="true" (openChange)="$event || close()">
        <ng-template vtDrawerActions>
          <button
            vtButton
            variant="secondary"
            size="icon-sm"
            aria-label="Prospect précédent"
            [disabled]="!previousId()"
            (click)="goTo(previousId())"
          >
            <ng-icon name="lucideChevronLeft" size="16" aria-hidden="true" />
          </button>
          <button
            vtButton
            variant="secondary"
            size="icon-sm"
            aria-label="Prospect suivant"
            [disabled]="!nextId()"
            (click)="goTo(nextId())"
          >
            <ng-icon name="lucideChevronRight" size="16" aria-hidden="true" />
          </button>
        </ng-template>
        <ng-template vtDrawerContent>
          <ng-container [ngTemplateOutlet]="content" />
        </ng-template>
      </vt-drawer>
    } @else {
      <a
        routerLink="/prospects"
        queryParamsHandling="preserve"
        class="inline-flex min-h-11 items-center gap-1 self-start text-[15px] font-semibold text-primary"
      >
        <ng-icon name="lucideChevronLeft" size="20" aria-hidden="true" />Prospects
      </a>
      <ng-container [ngTemplateOutlet]="content" />
    }

    <ng-template #content>
      @if (notFound()) {
        <vt-card>
          <vt-empty-state
            icon="lucideInbox"
            title="Ce prospect n’existe plus"
            description="Il a peut-être été supprimé."
          >
            <button vtButton variant="secondary" size="sm" (click)="close()">
              Retour aux prospects
            </button>
          </vt-empty-state>
        </vt-card>
      } @else if (detail.error() && !lead()) {
        <vt-card>
          <vt-empty-state
            icon="lucideTriangleAlert"
            title="Impossible de charger la fiche"
            description="Vérifiez votre connexion, puis réessayez."
          >
            <button vtButton variant="secondary" size="sm" (click)="detail.reload()">
              Réessayer
            </button>
          </vt-empty-state>
        </vt-card>
      } @else if (lead(); as lead) {
        <!-- Une instance par prospect : la note en cours part avec le bon prospect. -->
        @for (current of [lead]; track current.id) {
          <vt-lead-detail
            [lead]="current"
            [mode]="isDesktop() ? 'drawer' : 'page'"
            (changed)="onChanged($event)"
            (noteSaved)="onNoteSaved($event)"
            (contacted)="onContacted()"
            (deleted)="onDeleted()"
          />
        }
      } @else {
        <div class="flex flex-col gap-4" aria-busy="true">
          <span class="sr-only" role="status">Chargement de la fiche…</span>
          <vt-skeleton class="h-14 rounded-tile" />
          <vt-skeleton class="h-10 rounded-field" />
          <vt-skeleton class="h-40 rounded-card" />
          <vt-skeleton class="h-40 rounded-card" />
        </div>
      }
    </ng-template>
  `,
})
export class LeadPage {
  private readonly state = inject(ProspectsState);
  private readonly site = inject(SiteContext);
  private readonly router = inject(Router);

  /** Paramètre de route (liaison des entrées du routeur). */
  readonly leadId = input.required<string>();

  protected readonly isDesktop = this.state.isDesktop;

  constructor() {
    const chrome = inject(ShellChrome);
    effect(() => chrome.bottomNavHidden.set(!this.isDesktop()));
    inject(DestroyRef).onDestroy(() => chrome.bottomNavHidden.set(false));
  }

  protected readonly detail = httpResource<LeadDetailData>(() => {
    const siteId = this.site.siteId();
    return siteId ? `/api/sites/${siteId}/leads/${this.leadId()}` : undefined;
  });

  /** Fiche affichée : celle chargée, remplacée par la réponse de chaque modification. */
  protected readonly lead = linkedSignal(() => {
    const value = this.detail.hasValue() ? this.detail.value() : undefined;
    return value?.id === this.leadId() ? value : undefined;
  });

  protected readonly notFound = computed(() => statusOf(this.detail.error()) === 404);

  private readonly position = computed(() => this.state.orderedIds().indexOf(this.leadId()));
  protected readonly previousId = computed(() => {
    const index = this.position();
    return index > 0 ? (this.state.orderedIds()[index - 1] ?? null) : null;
  });
  protected readonly nextId = computed(() => {
    const index = this.position();
    const ids = this.state.orderedIds();
    return index >= 0 && index < ids.length - 1 ? (ids[index + 1] ?? null) : null;
  });

  protected goTo(id: string | null): void {
    if (id) void this.router.navigate(['/prospects', id], { queryParamsHandling: 'preserve' });
  }

  protected close(): void {
    void this.router.navigate(['/prospects'], { queryParamsHandling: 'preserve' });
  }

  protected onChanged(lead: LeadDetailData): void {
    this.lead.set(lead);
    this.state.refresh();
  }

  /** La note n'apparaît dans aucune liste : pas de rechargement. */
  protected onNoteSaved(lead: LeadDetailData): void {
    this.lead.set(lead);
  }

  protected onContacted(): void {
    this.detail.reload();
    this.state.refresh();
  }

  protected onDeleted(): void {
    this.state.refresh();
    this.close();
  }
}

function statusOf(error: unknown): number | undefined {
  if (error instanceof HttpErrorResponse) return error.status;
  const cause = (error as { cause?: unknown } | undefined)?.cause;
  return cause instanceof HttpErrorResponse ? cause.status : undefined;
}
