import { HttpClient, httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import {
  DEVICE_TYPE_LABELS,
  type DashboardPeriod,
  type DeviceType,
  type SearchConsoleConnectResponse,
  type VisibilityResponse,
} from '@weboria/shared-types';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  IconTile,
  KpiCard,
  PageHeader,
  SegmentedControl,
  Skeleton,
  StackedBar,
  type StackedBarSegment,
  type Tone,
} from '@weboria/ui';
import { firstValueFrom, map } from 'rxjs';
import { apiErrorMessage } from '../core/http-errors';
import { injectIsDesktop } from '../core/layout/viewport';
import { variation } from '../core/format';
import { SiteContext } from '../core/site/site-context';
import { AudienceChart } from './audience-chart';
import {
  AdvancedCard,
  CitiesCard,
  PagesCard,
  SearchConsoleCard,
  SearchesTable,
} from './visibility-cards';
import {
  durationChange,
  formatDecimal,
  formatDuration,
  formatInteger,
  formatPlaces,
  formatRate,
} from './visibility-format';

interface KpiView {
  label: string;
  value: string;
  delta?: string;
  trend: 'up' | 'down' | 'flat';
  positive: boolean;
  caption: string;
}

const DEVICE_TONES: Readonly<Record<DeviceType, Tone>> = {
  MOBILE: 'green',
  DESKTOP: 'blue',
  TABLET: 'amber',
};

/** Issue de la connexion Search Console, lue au retour de Google (`?searchConsole=`). */
const CONNECTION_MESSAGES: Readonly<Record<string, { text: string; tone: Tone }>> = {
  connected: {
    text: 'Search Console est relié. Vos recherches Google apparaîtront sous 24 à 48 heures.',
    tone: 'green',
  },
  'property-not-found': {
    text: 'Compte Google relié, mais aucune propriété Search Console ne correspond à votre domaine.',
    tone: 'amber',
  },
  error: {
    text: 'La connexion à Search Console n’a pas abouti. Réessayez.',
    tone: 'red',
  },
};

/** Écran Visibilité (maquette AppVisibilite). */
@Component({
  selector: 'vt-visibility',
  imports: [
    Badge,
    Button,
    Card,
    EmptyState,
    IconTile,
    KpiCard,
    PageHeader,
    SegmentedControl,
    Skeleton,
    StackedBar,
    AudienceChart,
    CitiesCard,
    PagesCard,
    AdvancedCard,
    SearchConsoleCard,
    SearchesTable,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-4 lg:gap-[22px]' },
  templateUrl: './visibility.html',
})
export class Visibility {
  private readonly http = inject(HttpClient);
  private readonly document = inject(DOCUMENT);
  protected readonly site = inject(SiteContext);

  protected readonly period = signal<DashboardPeriod>('30d');
  protected readonly periods = [
    { value: '7d' as const, label: '7 j' },
    { value: '30d' as const, label: '30 j' },
    { value: '3m' as const, label: '3 mois' },
    { value: '12m' as const, label: '12 mois' },
  ];

  protected readonly visibility = httpResource<VisibilityResponse>(() => {
    const id = this.site.siteId();
    return id
      ? { url: `/api/sites/${id}/visibility`, params: { period: this.period() } }
      : undefined;
  });

  /** Dernières données : gardées pendant le chargement d'une autre période, oubliées au changement de site. */
  protected readonly data = linkedSignal<
    { siteId: string | null; value: VisibilityResponse | undefined },
    VisibilityResponse | undefined
  >({
    source: () => ({
      siteId: this.site.siteId(),
      value: this.visibility.hasValue() ? this.visibility.value() : undefined,
    }),
    computation: (source, previous) =>
      source.value ??
      (previous && previous.source.siteId === source.siteId ? previous.value : undefined),
  });
  protected readonly reloading = computed(() => this.visibility.isLoading() && !!this.data());

  protected readonly connection = toSignal(
    inject(ActivatedRoute).queryParamMap.pipe(
      map((params) => CONNECTION_MESSAGES[params.get('searchConsole') ?? ''] ?? null),
    ),
    { initialValue: null },
  );

  /** Mobile : chiffres clés compacts sur deux colonnes (maquettes Mobile*). */
  protected readonly compact = computed(() => !this.isDesktop());
  private readonly isDesktop = injectIsDesktop();

  protected readonly canConnect = computed(() => this.site.site()?.role === 'OWNER');
  protected readonly connecting = signal(false);
  protected readonly connectError = signal<string | null>(null);

  /** Chiffres Google absents, ou connexion à refaire : la carte de connexion s'affiche. */
  protected readonly showConnect = computed(() => {
    const data = this.data();
    if (!data) return false;
    const state = data.searchConsole.state;
    return !data.google || (state !== 'CONNECTED' && state !== 'SYNC_FAILED');
  });

  protected readonly googleKpis = computed<KpiView[]>(() => {
    const google = this.data()?.google;
    if (!google) return [];
    const impressions = variation(google.impressions.value, google.impressions.previous, 'percent');
    const clicks = variation(google.clicks.value, google.clicks.previous, 'percent');
    // Position : plus petit = mieux ; « ↑ » quand le site remonte.
    const gained = round1(google.position.previous - google.position.value);
    const hasPosition = google.position.previous > 0 && google.position.value > 0 && gained !== 0;
    return [
      {
        label: 'Apparitions sur Google',
        value: formatInteger(google.impressions.value),
        ...kpiDelta(impressions),
        caption: 'fois où votre site a été affiché',
      },
      {
        label: 'Clics depuis Google',
        value: formatInteger(google.clicks.value),
        ...kpiDelta(clicks),
        caption: `taux de clic de ${formatRate(google.ctr.value)}`,
      },
      {
        label: 'Position moyenne',
        value: google.position.value > 0 ? formatDecimal(google.position.value) : '-',
        delta: hasPosition ? formatPlaces(gained) : undefined,
        trend: gained > 0 ? 'up' : 'down',
        positive: gained > 0,
        caption:
          google.positionQueries > 1
            ? `sur vos ${google.positionQueries} recherches principales`
            : 'sur votre recherche principale',
      },
    ];
  });

  protected readonly timeKpi = computed<KpiView | null>(() => {
    const data = this.data();
    if (!data) return null;
    const time = data.engagement.secondsPerVisit;
    const change = durationChange(time.value, time.previous);
    return {
      label: 'Temps passé sur le site',
      value: data.visits.value > 0 ? formatDuration(time.value) : '-',
      delta: change?.text,
      trend: change?.trend ?? 'flat',
      positive: change?.trend !== 'down',
      caption: `${formatDecimal(data.engagement.pagesPerVisit)} pages vues par visite`,
    };
  });

  protected readonly devices = computed<StackedBarSegment[]>(() =>
    (this.data()?.devices ?? []).map((device) => ({
      label: DEVICE_TYPE_LABELS[device.device],
      value: device.visits,
      tone: DEVICE_TONES[device.device],
    })),
  );

  protected readonly disconnecting = signal(false);

  /** Déconnexion de Search Console (jetons révoqués, données gardées), puis rechargement. */
  protected async disconnect(): Promise<void> {
    const id = this.site.siteId();
    if (!id || this.disconnecting()) return;
    this.disconnecting.set(true);
    try {
      await firstValueFrom(this.http.delete(`/api/sites/${id}/integrations/search-console`));
      this.visibility.reload();
    } catch (error) {
      this.connectError.set(apiErrorMessage(error, 'Déconnexion impossible. Réessayez.'));
    } finally {
      this.disconnecting.set(false);
    }
  }

  protected async connect(): Promise<void> {
    const id = this.site.siteId();
    if (!id || this.connecting()) return;
    this.connecting.set(true);
    this.connectError.set(null);
    try {
      const { url } = await firstValueFrom(
        this.http.post<SearchConsoleConnectResponse>(
          `/api/sites/${id}/integrations/search-console`,
          {},
        ),
      );
      // Défense en profondeur : on ne quitte le dashboard que pour la page de Google.
      if (!url.startsWith('https://accounts.google.com/')) throw new Error('URL inattendue');
      this.document.location.assign(url);
    } catch (error) {
      this.connectError.set(apiErrorMessage(error, 'Connexion à Google impossible. Réessayez.'));
      this.connecting.set(false);
    }
  }
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function kpiDelta(
  change: ReturnType<typeof variation>,
): Pick<KpiView, 'delta' | 'trend' | 'positive'> {
  return {
    delta: change && change.trend !== 'flat' ? change.text : undefined,
    trend: change?.trend ?? 'flat',
    positive: change?.trend !== 'down',
  };
}
