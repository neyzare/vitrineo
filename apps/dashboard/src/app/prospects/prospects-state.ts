import { httpResource } from '@angular/common/http';
import { computed, inject, Injectable, linkedSignal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, type Params, Router } from '@angular/router';
import {
  LEAD_STATUSES,
  type LeadBoardResponse,
  type LeadListResponse,
  type LeadStatus,
  type LeadSummaryResponse,
  TRAFFIC_SOURCES,
  type TrafficSource,
} from '@weboria/shared-types';
import { injectIsDesktop } from '../core/layout/viewport';
import { SiteContext } from '../core/site/site-context';

export type ProspectsView = 'kanban' | 'liste';

/** Filtres de l'écran, lus dans l'URL (partageable, conservée au retour de la fiche). */
export interface ProspectsFilters {
  view: ProspectsView;
  status: LeadStatus | null;
  source: TrafficSource | null;
  q: string;
  page: number;
}

/**
 * État de l'écran Prospects, partagé par la page et la fiche (route enfant) : filtres de
 * l'URL, données (résumé, liste ou kanban) et ordre des prospects pour « Précédent /
 * Suivant » dans la fiche. Fourni par le composant Prospects.
 */
@Injectable()
export class ProspectsState {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly site = inject(SiteContext);
  readonly isDesktop = injectIsDesktop();

  private readonly params = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });

  readonly filters = computed<ProspectsFilters>(() => {
    const params = this.params();
    const status = params.get('statut');
    const source = params.get('source');
    const page = Number(params.get('page'));
    return {
      view: params.get('vue') === 'liste' ? 'liste' : 'kanban',
      status: LEAD_STATUSES.find((value) => value === status) ?? null,
      source: TRAFFIC_SOURCES.find((value) => value === source) ?? null,
      q: params.get('q')?.trim() ?? '',
      page: Number.isInteger(page) && page > 0 ? page : 1,
    };
  });

  /** Le kanban n'existe que sur grand écran ; sur mobile, la liste en cartes. */
  readonly showBoard = computed(() => this.isDesktop() && this.filters().view === 'kanban');

  private readonly baseParams = computed(() => {
    const { source, q } = this.filters();
    return { ...(source ? { source } : {}), ...(q ? { q } : {}) };
  });

  readonly summary = httpResource<LeadSummaryResponse>(() => {
    const id = this.site.siteId();
    return id ? { url: `/api/sites/${id}/leads/summary`, params: this.baseParams() } : undefined;
  });

  readonly list = httpResource<LeadListResponse>(() => {
    const id = this.site.siteId();
    if (!id || this.showBoard()) return undefined;
    const { status, page } = this.filters();
    return {
      url: `/api/sites/${id}/leads`,
      params: { ...this.baseParams(), ...(status ? { status } : {}), page },
    };
  });

  readonly board = httpResource<LeadBoardResponse>(() => {
    const id = this.site.siteId();
    return id && this.showBoard()
      ? { url: `/api/sites/${id}/leads/board`, params: this.baseParams() }
      : undefined;
  });

  /**
   * Dernières données de la liste, gardées pendant le chargement de la page suivante ou d'un
   * autre filtre (pas de retour aux squelettes) ; oubliées au changement de site.
   */
  readonly listData = keepPrevious(
    () => this.site.siteId(),
    () => (this.list.hasValue() ? this.list.value() : undefined),
  );
  readonly boardData = keepPrevious(
    () => this.site.siteId(),
    () => (this.board.hasValue() ? this.board.value() : undefined),
  );
  readonly summaryData = keepPrevious(
    () => this.site.siteId(),
    () => (this.summary.hasValue() ? this.summary.value() : undefined),
  );

  /** Prospects dans l'ordre affiché, pour naviguer d'une fiche à l'autre. */
  readonly orderedIds = computed<string[]>(() => {
    if (this.showBoard()) {
      const status = this.filters().status;
      return (this.boardData()?.columns ?? [])
        .filter((column) => !status || column.status === status)
        .flatMap((column) => column.items.map((lead) => lead.id));
    }
    return this.listData()?.items.map((lead) => lead.id) ?? [];
  });

  /** Met à jour les filtres dans l'URL ; revient à la page 1 sauf changement de page. */
  setFilters(changes: Partial<ProspectsFilters>): void {
    const next = { ...this.filters(), ...(changes.page ? {} : { page: 1 }), ...changes };
    const queryParams: Params = {
      vue: next.view === 'liste' ? 'liste' : null,
      statut: next.status,
      source: next.source,
      q: next.q || null,
      page: next.page > 1 ? next.page : null,
    };
    void this.router.navigate([], {
      relativeTo: this.route.firstChild ?? this.route,
      queryParams,
      replaceUrl: changes.q !== undefined,
    });
  }

  /** Après une modification : recharge le résumé, la vue affichée et les badges de la coquille. */
  refresh(): void {
    this.summary.reload();
    if (this.showBoard()) this.board.reload();
    else this.list.reload();
    this.site.layout.reload();
  }
}

/** Valeur courante, ou la précédente tant que la clé (le site) ne change pas. */
function keepPrevious<K, V>(key: () => K, value: () => V | undefined) {
  return linkedSignal<{ key: K; value: V | undefined }, V | undefined>({
    source: () => ({ key: key(), value: value() }),
    computation: (source, previous) =>
      source.value ?? (previous && previous.source.key === source.key ? previous.value : undefined),
  });
}
