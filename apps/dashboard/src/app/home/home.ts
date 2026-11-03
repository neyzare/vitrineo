import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import type { DashboardPeriod, DashboardResponse, KpiValue } from '@weboria/shared-types';
import {
  Avatar,
  Button,
  Card,
  EmptyState,
  IconTile,
  KpiCard,
  type KpiTone,
  PageHeader,
  SegmentedControl,
  Skeleton,
} from '@weboria/ui';
import { AuthStore } from '../core/auth/auth-store';
import { formatInteger, formatPercent, formatSince, variation } from '../core/format';
import { SiteContext } from '../core/site/site-context';
import {
  AdviceBanner,
  FunnelCard,
  PendingCard,
  PendingListMobile,
  SearchesCard,
  SourcesCard,
} from './home-cards';
import { VisitsChart } from './visits-chart';

interface PeriodText {
  /** « ces 30 derniers jours » */
  current: string;
  /** « le mois dernier » */
  previous: string;
}

const PERIOD_TEXT: Readonly<Record<DashboardPeriod, PeriodText>> = {
  '7d': { current: 'ces 7 derniers jours', previous: 'la semaine dernière' },
  '30d': { current: 'ces 30 derniers jours', previous: 'le mois dernier' },
  '3m': { current: 'ces 3 derniers mois', previous: 'les 3 mois précédents' },
  '12m': { current: 'ces 12 derniers mois', previous: 'l’année précédente' },
};

interface KpiView {
  label: string;
  shortLabel: string;
  value: string;
  delta?: string;
  trend: 'up' | 'down' | 'flat';
  positive: boolean;
  caption: string;
  bars: number[];
  tone: KpiTone;
}

/** Écran Accueil (maquettes AppAccueil et MobileAccueil). */
@Component({
  selector: 'vt-home',
  imports: [
    RouterLink,
    NgIcon,
    Avatar,
    Button,
    Card,
    EmptyState,
    IconTile,
    KpiCard,
    PageHeader,
    SegmentedControl,
    Skeleton,
    AdviceBanner,
    FunnelCard,
    PendingCard,
    PendingListMobile,
    SearchesCard,
    SourcesCard,
    VisitsChart,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-4 lg:gap-[22px]' },
  templateUrl: './home.html',
})
export class Home {
  private readonly store = inject(AuthStore);
  protected readonly site = inject(SiteContext);

  protected readonly period = signal<DashboardPeriod>('30d');
  protected readonly periods = [
    { value: '7d' as const, label: '7 j' },
    { value: '30d' as const, label: '30 j' },
    { value: '3m' as const, label: '3 mois' },
    { value: '12m' as const, label: '12 mois' },
  ];
  /** Mobile : 7 j et 30 j, plus la période choisie sur grand écran si c'en est une autre. */
  protected readonly mobilePeriods = computed(() =>
    this.periods.filter((option, index) => index < 2 || option.value === this.period()),
  );
  /** « Plus tard » sur le conseil ; oublié au changement de site. */
  protected readonly adviceDismissed = linkedSignal({
    source: () => this.site.siteId(),
    computation: () => false,
  });

  protected readonly dashboard = httpResource<DashboardResponse>(() => {
    const id = this.site.siteId();
    return id
      ? { url: `/api/sites/${id}/dashboard`, params: { period: this.period() } }
      : undefined;
  });

  /**
   * Dernières données reçues : gardées à l'écran pendant qu'une autre période se charge (pas de
   * retour aux squelettes, le focus reste en place) ; oubliées au changement de site.
   */
  protected readonly data = linkedSignal<
    { siteId: string | null; value: DashboardResponse | undefined },
    DashboardResponse | undefined
  >({
    source: () => ({
      siteId: this.site.siteId(),
      value: this.dashboard.hasValue() ? this.dashboard.value() : undefined,
    }),
    computation: (source, previous) =>
      source.value ??
      (previous && previous.source.siteId === source.siteId ? previous.value : undefined),
  });
  protected readonly reloading = computed(() => this.dashboard.isLoading() && !!this.data());
  protected readonly firstName = computed(() => this.store.user()?.firstName ?? '');
  protected readonly userName = computed(() => {
    const user = this.store.user();
    return user ? `${user.firstName} ${user.lastName}` : '';
  });
  protected readonly text = computed(() => PERIOD_TEXT[this.period()]);

  /** Aucune statistique ni demande : site tout juste en ligne. */
  protected readonly isEmpty = computed(() => {
    const data = this.data();
    return (
      !!data &&
      data.kpis.visits.value === 0 &&
      data.kpis.visits.previous === 0 &&
      data.kpis.leads.value === 0 &&
      data.pending.total === 0
    );
  });

  protected readonly alert = computed(() => {
    const pending = this.data()?.pending;
    if (!pending?.total) return null;
    const oldest = pending.oldestReceivedAt ? formatSince(pending.oldestReceivedAt) : null;
    return {
      title:
        pending.total > 1
          ? `${pending.total} demandes attendent votre réponse`
          : '1 demande attend votre réponse',
      mobileTitle:
        pending.total > 1 ? `${pending.total} demandes à traiter` : '1 demande à traiter',
      oldest: oldest ? `La plus ancienne date ${oldest}.` : '',
    };
  });

  protected readonly kpis = computed<KpiView[]>(() => {
    const data = this.data();
    if (!data) return [];
    const { leads, callClicks, visits, contactRate } = data.kpis;
    const previous = this.text().previous;
    const everyN = contactRate.value > 0 ? Math.round(100 / contactRate.value) : 0;
    return [
      kpiView(
        'Demandes reçues',
        'Demandes',
        leads,
        'percent',
        'green',
        `contre ${formatInteger(leads.previous)} ${previous}`,
      ),
      kpiView(
        'Appels depuis le site',
        'Appels',
        callClicks,
        'percent',
        'blue',
        'clics sur le bouton Appeler',
      ),
      kpiView(
        'Visites',
        'Visites',
        visits,
        'percent',
        'violet',
        `contre ${formatInteger(visits.previous)} ${previous}`,
      ),
      {
        ...kpiView(
          'Taux de contact',
          'Taux de contact',
          contactRate,
          'points',
          'amber',
          everyN
            ? `1 visiteur sur ${formatInteger(everyN)} vous contacte`
            : 'Aucun contact sur cette période',
        ),
        value: formatPercent(contactRate.value),
      },
    ];
  });

  /** Mobile : demandes, appels, visites, clients gagnés (maquette MobileAccueil). */
  protected readonly mobileKpis = computed<KpiView[]>(() => {
    const data = this.data();
    const [leads, calls, visits] = this.kpis();
    if (!data || !leads || !calls || !visits) return [];
    return [
      leads,
      calls,
      visits,
      kpiView('Clients gagnés', 'Clients gagnés', data.kpis.wonLeads, 'absolute', 'green', ''),
    ];
  });
}

function kpiView(
  label: string,
  shortLabel: string,
  kpi: KpiValue,
  kind: 'percent' | 'points' | 'absolute',
  tone: KpiTone,
  caption: string,
): KpiView {
  const change = variation(kpi.value, kpi.previous, kind);
  return {
    label,
    shortLabel,
    value: formatInteger(kpi.value),
    delta: change && change.trend !== 'flat' ? change.text : undefined,
    trend: change?.trend ?? 'flat',
    positive: change?.trend !== 'down',
    caption,
    bars: kpi.series,
    tone,
  };
}
