import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import {
  type LeadDetail,
  type LeadStatus,
  TRAFFIC_SOURCE_LABELS,
  TRAFFIC_SOURCES,
  type TrafficSource,
} from '@weboria/shared-types';
import {
  Button,
  Card,
  Chip,
  Drawer,
  DrawerContent,
  EmptyState,
  PageHeader,
  SegmentedControl,
  Skeleton,
} from '@weboria/ui';
import { debounceTime, distinctUntilChanged, filter, map, Subject } from 'rxjs';
import { formatInteger, formatPercent } from '../core/format';
import { SiteContext } from '../core/site/site-context';
import { formatAmount, formatDuration } from './lead-format';
import { STATUS_TABS } from './lead-labels';
import { LeadCreate } from './lead-create';
import { LeadsBoard } from './leads-board';
import { LeadsList } from './leads-list';
import { ProspectsState, type ProspectsView } from './prospects-state';

/**
 * Écran Prospects (maquettes AppProspects, AppProspectsListe et MobileProspects) : onglets
 * de statut, recherche, source, indicateurs, puis kanban ou liste. La fiche est une route
 * enfant (`/prospects/:leadId`) : tiroir sur grand écran, page sur mobile.
 */
@Component({
  selector: 'vt-prospects',
  imports: [
    NgTemplateOutlet,
    RouterOutlet,
    NgIcon,
    Button,
    Card,
    Chip,
    Drawer,
    DrawerContent,
    EmptyState,
    PageHeader,
    SegmentedControl,
    Skeleton,
    LeadCreate,
    LeadsBoard,
    LeadsList,
  ],
  providers: [ProspectsState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col' },
  templateUrl: './prospects.html',
})
export class Prospects {
  protected readonly state = inject(ProspectsState);
  private readonly site = inject(SiteContext);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly filters = this.state.filters;
  protected readonly tabs = STATUS_TABS;
  protected readonly sources = TRAFFIC_SOURCES.map((source) => ({
    value: source,
    label: TRAFFIC_SOURCE_LABELS[source],
  }));
  protected readonly views = [
    { value: 'liste' as const, label: 'Liste' },
    { value: 'kanban' as const, label: 'Kanban' },
  ];

  /** Prospect ouvert (route enfant) : sur mobile, la fiche remplace la liste. */
  protected readonly activeLeadId = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => this.childLeadId()),
    ),
    { initialValue: this.childLeadId() },
  );

  protected readonly counts = computed(() => this.state.summaryData()?.counts);
  protected readonly stats = computed(() => {
    const stats = this.state.summaryData()?.stats;
    if (!stats) return [];
    return [
      { label: 'Devis en cours', value: formatAmount(stats.openQuotesCents) },
      { label: 'Taux de conversion', value: formatPercent(stats.conversionRate) },
      {
        label: 'Délai moyen de rappel',
        value:
          stats.averageCallbackMinutes === null
            ? '-'
            : formatDuration(stats.averageCallbackMinutes),
      },
      { label: 'Signé ce mois-ci', value: formatAmount(stats.wonThisMonthCents) },
    ];
  });
  protected readonly subtitle = computed(() => {
    const total = this.counts()?.ALL;
    if (this.state.showBoard() || total === undefined) {
      return 'Toutes les personnes qui vous ont contacté via votre site, au même endroit.';
    }
    return total > 1
      ? `${formatInteger(total)} contacts reçus via votre site.`
      : `${total} contact reçu via votre site.`;
  });

  /** Premier chargement de la vue affichée. */
  protected readonly loading = computed(() =>
    this.state.showBoard() ? !this.state.boardData() : !this.state.listData(),
  );
  protected readonly failed = computed(() =>
    this.state.showBoard() ? !!this.state.board.error() : !!this.state.list.error(),
  );

  /** Export CSV : propriétaire seulement (l'API refuse un collaborateur). */
  protected readonly exportUrl = computed(() => {
    const id = this.site.siteId();
    if (!id || this.site.site()?.role !== 'OWNER') return null;
    const { status, source, q } = this.filters();
    const params = new URLSearchParams({
      ...(status ? { status } : {}),
      ...(source ? { source } : {}),
      ...(q ? { q } : {}),
    }).toString();
    return `/api/sites/${id}/leads/export.csv${params ? `?${params}` : ''}`;
  });

  /** Recherche saisie, envoyée dans l'URL après une courte pause. */
  protected readonly search = linkedSignal<string, string>({
    source: () => this.filters().q,
    // Saisie en cours (« jean ») : on garde le texte tapé, espaces compris, pour ne pas
    // déplacer le curseur ; seul un changement venu d'ailleurs (retour arrière) le remplace.
    computation: (q, previous) => (previous && previous.value.trim() === q ? previous.value : q),
  });
  private readonly searchInput = new Subject<string>();

  protected readonly createOpen = signal(false);
  protected readonly createStatus = signal<LeadStatus>('NEW');

  constructor() {
    this.searchInput
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed())
      .subscribe((q) => this.state.setFilters({ q: q.trim() }));
  }

  protected onSearch(value: string): void {
    this.search.set(value);
    this.searchInput.next(value);
  }

  protected selectStatus(status: LeadStatus | null): void {
    this.state.setFilters({ status });
  }

  protected selectSource(value: string): void {
    const source = TRAFFIC_SOURCES.find((item) => item === value) ?? null;
    this.state.setFilters({ source: source as TrafficSource | null });
  }

  protected selectView(view: ProspectsView | undefined): void {
    if (view) this.state.setFilters({ view });
  }

  protected count(status: LeadStatus | null): number | undefined {
    return this.counts()?.[status ?? 'ALL'];
  }

  protected retry(): void {
    if (this.state.showBoard()) this.state.board.reload();
    else this.state.list.reload();
    this.state.summary.reload();
  }

  protected openCreate(status: LeadStatus = 'NEW'): void {
    this.createStatus.set(status);
    this.createOpen.set(true);
  }

  protected onCreated(lead: LeadDetail): void {
    this.createOpen.set(false);
    this.state.refresh();
    void this.router.navigate(['/prospects', lead.id], { queryParamsHandling: 'preserve' });
  }

  private childLeadId(): string | null {
    return this.route.firstChild?.snapshot.paramMap.get('leadId') ?? null;
  }
}
