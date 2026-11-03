import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import type { VisibilityDailyPoint } from '@weboria/shared-types';
import { SegmentedControl } from '@weboria/ui';
import type { EChartsCoreOption } from 'echarts/core';
import { NgxEchartsDirective, provideEchartsCore } from 'ngx-echarts';
import { formatInteger, formatShortDay } from '../core/format';

export type AudienceMetric = 'visits' | 'pageViews' | 'leads';

interface Bar {
  label: string;
  value: number;
  weekend: boolean;
}

const METRIC_LABELS: Readonly<Record<AudienceMetric, string>> = {
  visits: 'visites',
  pageViews: 'pages vues',
  leads: 'demandes',
};

/** Au-delà, une barre par semaine (12 mois : 52 barres lisibles au lieu de 365). */
const MAX_DAILY_BARS = 92;

/**
 * « Audience » (maquette Visibilité) : visites, pages vues ou demandes par jour, week-ends en
 * clair. Echarts est chargé à la demande ; couleurs lues dans les tokens CSS.
 */
@Component({
  selector: 'vt-audience-chart',
  imports: [NgxEchartsDirective, SegmentedControl],
  providers: [
    provideEchartsCore({
      echarts: () => import('../core/echarts-setup').then((module) => module.default),
    }),
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-3.5' },
  template: `
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div class="flex flex-col gap-[3px]">
        <h2 class="text-base font-semibold text-ink">Audience</h2>
        <p class="text-[13px] text-muted">{{ subtitle() }}</p>
      </div>
      <vt-segmented-control aria-label="Mesure affichée" [options]="metrics" [(value)]="metric" />
    </div>
    @if (!weekly()) {
      <div class="flex gap-4" aria-hidden="true">
        <span class="flex items-center gap-1.5 text-xs text-muted">
          <span class="size-2.5 rounded-full bg-chart-violet"></span>En semaine
        </span>
        <span class="flex items-center gap-1.5 text-xs text-muted">
          <span class="size-2.5 rounded-full bg-chart-violet-soft"></span>Week-end
        </span>
      </div>
    }
    <!-- Canvas masqué aux lecteurs d'écran : le résumé ci-dessous en donne l'essentiel. -->
    <div
      echarts
      class="h-[200px] w-full"
      aria-hidden="true"
      [options]="options()"
      [autoResize]="true"
    ></div>
    <p class="sr-only">{{ summary() }}</p>
  `,
})
export class AudienceChart {
  readonly points = input.required<readonly VisibilityDailyPoint[]>();

  protected readonly metrics = [
    { value: 'visits' as const, label: 'Visites' },
    { value: 'pageViews' as const, label: 'Pages vues' },
    { value: 'leads' as const, label: 'Demandes' },
  ];
  protected readonly metric = signal<AudienceMetric>('visits');

  private readonly colors = readColors(inject(DOCUMENT));

  protected readonly weekly = computed(() => this.points().length > MAX_DAILY_BARS);

  protected readonly subtitle = computed(() => {
    const label = METRIC_LABELS[this.metric()];
    const text = label.charAt(0).toUpperCase() + label.slice(1);
    return this.weekly() ? `${text} par semaine` : `${text} par jour, week-ends en clair`;
  });

  private readonly bars = computed(() => toBars(this.points(), this.metric(), this.weekly()));

  /** Alternative textuelle : total, moyennes en semaine et le week-end, meilleur jour. */
  protected readonly summary = computed(() => {
    const metric = this.metric();
    const label = METRIC_LABELS[metric];
    const points = this.points();
    const total = points.reduce((sum, point) => sum + point[metric], 0);
    const days = toBars(points, metric, false);
    const average = (weekend: boolean) => {
      const list = days.filter((day) => day.weekend === weekend);
      return list.length ? list.reduce((sum, day) => sum + day.value, 0) / list.length : 0;
    };
    const best = days.reduce<Bar | null>(
      (top, day) => (!top || day.value > top.value ? day : top),
      null,
    );
    return (
      `${formatInteger(total)} ${label} sur la période. En moyenne ${formatInteger(Math.round(average(false)))} ` +
      `par jour de semaine et ${formatInteger(Math.round(average(true)))} par jour de week-end.` +
      (best && best.value > 0
        ? ` Meilleur jour : ${best.label}, ${formatInteger(best.value)}.`
        : '')
    );
  });

  protected readonly options = computed<EChartsCoreOption>(() => {
    const bars = this.bars();
    const { strong, soft, faint, line } = this.colors;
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
        data: bars.map((bar) => bar.label),
        axisTick: { show: false },
        axisLine: { lineStyle: { color: line } },
        // Première et dernière date toujours affichées, trois repères entre les deux.
        axisLabel: {
          color: faint,
          fontSize: 11,
          interval: (index: number) => axisTicks(bars.length).has(index),
        },
      },
      yAxis: {
        type: 'value',
        splitNumber: 3,
        minInterval: 1,
        axisLabel: {
          color: faint,
          fontSize: 11,
          formatter: (value: number) => formatInteger(value),
        },
        splitLine: { lineStyle: { color: line, type: 'dashed' } },
      },
      series: [
        {
          name: this.metrics.find((option) => option.value === this.metric())?.label,
          type: 'bar',
          data: bars.map((bar) => ({
            value: bar.value,
            itemStyle: { color: bar.weekend ? soft : strong },
          })),
          itemStyle: { borderRadius: [4, 4, 0, 0] },
          barMaxWidth: 16,
        },
      ],
    };
  });
}

export function toBars(
  points: readonly VisibilityDailyPoint[],
  metric: AudienceMetric,
  weekly: boolean,
): Bar[] {
  if (!weekly) {
    return points.map((point) => {
      const weekday = new Date(`${point.date}T12:00:00Z`).getUTCDay();
      return {
        label: formatShortDay(point.date),
        value: point[metric],
        weekend: weekday === 0 || weekday === 6,
      };
    });
  }
  // Semaines calées sur la fin de la période : la dernière barre couvre les 7 derniers jours
  // (une semaine incomplète serait prise pour une chute) ; la plus ancienne peut être partielle.
  const bars: Bar[] = [];
  const offset = points.length % 7;
  points.forEach((point, index) => {
    if (index === 0 || (index - offset) % 7 === 0) {
      bars.push({ label: formatShortDay(point.date), value: 0, weekend: false });
    }
    const bar = bars[bars.length - 1];
    if (bar) bar.value += point[metric];
  });
  return bars;
}

/** Index des dates affichées sur l'axe : 0, 1/4, 1/2, 3/4 et le dernier. */
export function axisTicks(count: number): Set<number> {
  if (count <= 0) return new Set();
  const last = count - 1;
  return new Set([0, 0.25, 0.5, 0.75, 1].map((ratio) => Math.round(last * ratio)));
}

function readColors(document: Document) {
  const styles = document.defaultView?.getComputedStyle(document.documentElement);
  const token = (name: string) => styles?.getPropertyValue(`--color-${name}`).trim() || undefined;
  return {
    strong: token('chart-violet'),
    soft: token('chart-violet-soft'),
    faint: token('faint'),
    line: token('line-soft'),
  };
}
