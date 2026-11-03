import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import type { DailyPoint } from '@weboria/shared-types';
import { SegmentedControl } from '@weboria/ui';
import type { EChartsCoreOption } from 'echarts/core';
import { NgxEchartsDirective, provideEchartsCore } from 'ngx-echarts';
import { formatInteger, formatShortDay } from '../core/format';

export type Granularity = 'day' | 'week' | 'month';

interface Bucket {
  label: string;
  visits: number;
  leads: number;
}

/**
 * « Visites et demandes » (maquette Accueil) : barres par jour, semaine ou mois. Echarts est
 * chargé à la demande ; les couleurs viennent des tokens CSS (aucune couleur en dur).
 */
@Component({
  selector: 'vt-visits-chart',
  imports: [NgxEchartsDirective, SegmentedControl],
  providers: [
    provideEchartsCore({
      echarts: () => import('../core/echarts-setup').then((module) => module.default),
    }),
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-4' },
  template: `
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div class="flex flex-col gap-[3px]">
        <h2 class="text-base font-semibold text-ink">Visites et demandes</h2>
        <p class="text-[13px] text-muted">{{ subtitle() }}</p>
      </div>
      <vt-segmented-control
        aria-label="Regrouper par"
        [options]="granularities"
        [(value)]="granularity"
      />
    </div>
    <div class="flex gap-4" aria-hidden="true">
      <span class="flex items-center gap-1.5 text-xs text-muted">
        <span class="size-2.5 rounded-full bg-kpi-bar"></span>Visites
      </span>
      <span class="flex items-center gap-1.5 text-xs text-muted">
        <span class="size-2.5 rounded-full bg-primary"></span>Demandes
      </span>
    </div>
    <!-- Canvas masqué aux lecteurs d'écran : le résumé ci-dessous en donne l'essentiel. -->
    <div
      echarts
      class="h-[210px] w-full"
      aria-hidden="true"
      [options]="options()"
      [autoResize]="true"
    ></div>
    <!-- Alternative textuelle du graphique pour les lecteurs d'écran. -->
    <p class="sr-only">{{ summary() }}</p>
  `,
})
export class VisitsChart {
  readonly points = input.required<readonly DailyPoint[]>();
  /** Libellé de la période (« les 30 derniers jours »). */
  readonly periodLabel = input.required<string>();

  protected readonly granularities = [
    { value: 'day' as const, label: 'Jour' },
    { value: 'week' as const, label: 'Semaine' },
    { value: 'month' as const, label: 'Mois' },
  ];
  protected readonly granularity = signal<Granularity>('day');

  private readonly colors = readColors(inject(DOCUMENT));

  protected readonly subtitle = computed(() => {
    const unit = { day: 'Jour par jour', week: 'Semaine par semaine', month: 'Mois par mois' }[
      this.granularity()
    ];
    return `${unit}, sur ${this.periodLabel()}`;
  });

  private readonly buckets = computed(() => group(this.points(), this.granularity()));

  protected readonly summary = computed(() => {
    const totals = this.points().reduce(
      (sum, point) => ({ visits: sum.visits + point.visits, leads: sum.leads + point.leads }),
      { visits: 0, leads: 0 },
    );
    return `${formatInteger(totals.visits)} visites et ${formatInteger(totals.leads)} demandes sur ${this.periodLabel()}.`;
  });

  protected readonly options = computed<EChartsCoreOption>(() => {
    const buckets = this.buckets();
    const { primary, bar, empty, faint, line } = this.colors;
    return {
      animationDuration: 300,
      grid: { left: 28, right: 4, top: 8, bottom: 24 },
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        valueFormatter: (value: unknown) => formatInteger(Number(value)),
      },
      xAxis: {
        type: 'category',
        data: buckets.map((bucket) => bucket.label),
        axisTick: { show: false },
        axisLine: { lineStyle: { color: line } },
        axisLabel: { color: faint, fontSize: 11, interval: labelInterval(buckets.length) },
      },
      yAxis: [
        {
          type: 'value',
          splitNumber: 3,
          axisLabel: {
            color: faint,
            fontSize: 11,
            formatter: (value: number) => formatInteger(value),
          },
          splitLine: { lineStyle: { color: line, type: 'dashed' } },
        },
        {
          // Échelle propre aux demandes (quelques unités contre des dizaines de visites),
          // invisible : chaque demande garde une hauteur lisible, comme dans la maquette.
          type: 'value',
          show: false,
          min: 0,
          max: Math.max(1, ...buckets.map((bucket) => bucket.leads)) * 2.6,
        },
      ],
      series: [
        {
          name: 'Visites',
          type: 'bar',
          data: buckets.map((bucket) => bucket.visits),
          itemStyle: { color: bar, borderRadius: [3, 3, 0, 0] },
          barMaxWidth: 12,
          barGap: '25%',
        },
        {
          name: 'Demandes',
          type: 'bar',
          yAxisIndex: 1,
          // Une barre grise très basse matérialise les jours sans demande (maquette).
          data: buckets.map((bucket) => ({
            value: bucket.leads,
            itemStyle: { color: bucket.leads ? primary : empty },
          })),
          itemStyle: { borderRadius: [3, 3, 0, 0] },
          barMaxWidth: 12,
          barMinHeight: 2,
        },
      ],
    };
  });
}

export function group(points: readonly DailyPoint[], granularity: Granularity): Bucket[] {
  if (granularity === 'day') {
    return points.map((point) => ({
      label: formatShortDay(point.date),
      visits: point.visits,
      leads: point.leads,
    }));
  }
  const buckets = new Map<string, Bucket>();
  for (const point of points) {
    const key = granularity === 'month' ? point.date.slice(0, 7) : weekStart(point.date);
    const bucket = buckets.get(key) ?? {
      // Premier jour réellement couvert (la semaine peut commencer avant la période).
      label: granularity === 'month' ? monthLabel(point.date) : formatShortDay(point.date),
      visits: 0,
      leads: 0,
    };
    bucket.visits += point.visits;
    bucket.leads += point.leads;
    buckets.set(key, bucket);
  }
  return [...buckets.values()];
}

/** Lundi de la semaine d'un jour `AAAA-MM-JJ`. */
function weekStart(day: string): string {
  const date = new Date(`${day}T12:00:00Z`);
  const offset = (date.getUTCDay() + 6) % 7;
  return new Date(date.getTime() - offset * 86_400_000).toISOString().slice(0, 10);
}

function monthLabel(day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString('fr-FR', {
    timeZone: 'UTC',
    month: 'short',
  });
}

/** Environ 5 étiquettes sur l'axe, comme la maquette. */
function labelInterval(count: number): number {
  return Math.max(0, Math.ceil(count / 5) - 1);
}

function readColors(document: Document) {
  const styles = document.defaultView?.getComputedStyle(document.documentElement);
  const token = (name: string) => styles?.getPropertyValue(`--color-${name}`).trim() || undefined;
  return {
    primary: token('primary'),
    bar: token('kpi-bar'),
    empty: token('line'),
    faint: token('faint'),
    line: token('line-soft'),
  };
}
