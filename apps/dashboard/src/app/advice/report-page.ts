import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import {
  type AdviceStatus,
  ofMonth,
  type ReportDetail,
  type ReportMetrics,
} from '@weboria/shared-types';
import { Badge, Button, Card, IconTile, PageHeader, type Tone } from '@weboria/ui';
import { frenchDate } from '../billing/billing-page';
import { apiErrorMessage } from '../core/http-errors';
import { SiteContext } from '../core/site/site-context';
import { adviceLink, adviceTile } from './advice-actions';
import { AdviceApi } from './advice-api';
import { reportMonthLabel } from './advice-page';

const STATUS_BADGES: Readonly<Record<AdviceStatus, { label: string; tone: Tone }>> = {
  TODO: { label: 'À faire', tone: 'amber' },
  APPLIED: { label: 'Appliqué', tone: 'green' },
  IGNORED: { label: 'Ignoré', tone: 'neutral' },
};

const numberFormat = new Intl.NumberFormat('fr-FR');

interface MetricTile {
  label: string;
  value: string;
  detail: string | null;
}

/** Variation en %, ou `null` sans mois précédent. */
function percent(value: number | undefined, previous: number | null | undefined): string | null {
  if (value === undefined || previous == null || !previous) return null;
  const change = Math.round(((value - previous) / previous) * 100);
  return `${change > 0 ? '+' : ''}${change} % sur un mois`;
}

export function reportTiles(metrics: Partial<ReportMetrics>): MetricTile[] {
  const tiles: MetricTile[] = [];
  if (metrics.leads !== undefined) {
    const delta = metrics.leadsPrevious != null ? metrics.leads - metrics.leadsPrevious : null;
    tiles.push({
      label: 'Demandes reçues',
      value: numberFormat.format(metrics.leads),
      detail:
        delta === null
          ? null
          : delta
            ? `${delta > 0 ? '+' : ''}${delta} sur un mois`
            : 'autant que le mois précédent',
    });
  }
  if (metrics.callClicks !== undefined) {
    tiles.push({
      label: 'Appels depuis le site',
      value: numberFormat.format(metrics.callClicks),
      detail: percent(metrics.callClicks, metrics.callClicksPrevious),
    });
  }
  if (metrics.visits !== undefined) {
    tiles.push({
      label: 'Visites',
      value: numberFormat.format(metrics.visits),
      detail: percent(metrics.visits, metrics.visitsPrevious),
    });
  }
  if (metrics.averagePosition != null) {
    const gained =
      metrics.averagePositionPrevious != null
        ? Math.round((metrics.averagePositionPrevious - metrics.averagePosition) * 10) / 10
        : null;
    tiles.push({
      label: 'Position moyenne Google',
      value: String(metrics.averagePosition).replace('.', ','),
      detail:
        gained === null || !gained
          ? null
          : `${gained > 0 ? 'gagne' : 'perd'} ${String(Math.abs(gained)).replace('.', ',')} place${Math.abs(gained) >= 2 ? 's' : ''}`,
    });
  }
  return tiles;
}

/** Rapport mensuel (contenu de l'e-mail EmailRapport) : chiffres, points forts, conseils. */
@Component({
  selector: 'vt-report-page',
  imports: [RouterLink, NgIcon, Badge, Button, Card, IconTile, PageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-[22px]' },
  template: `
    <vt-page-header
      [title]="report() ? 'Rapport ' + ofMonth(monthLabel()) : 'Rapport mensuel'"
      [subtitle]="sentText()"
    >
      <a vtButton variant="secondary" size="sm" routerLink="/conseils">
        <ng-icon name="lucideArrowLeft" size="16" aria-hidden="true" />
        Conseils IA
      </a>
    </vt-page-header>

    @if (report(); as report) {
      <div class="flex flex-col gap-2 rounded-card bg-primary-dark p-6">
        <p class="font-display text-[26px] leading-[1.15] font-bold text-surface">
          {{ report.headline }}
        </p>
        <p class="text-[15px] leading-normal text-mint-soft">{{ report.summary }}</p>
      </div>

      @if (tiles().length) {
        <dl class="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          @for (tile of tiles(); track tile.label) {
            <div class="flex flex-col gap-1 rounded-card border border-line bg-surface p-[18px]">
              <dt class="text-[13px] text-muted">{{ tile.label }}</dt>
              <dd class="font-display text-[28px] font-bold tracking-tight">{{ tile.value }}</dd>
              @if (tile.detail) {
                <dd class="text-[13px] font-semibold text-primary-dark">{{ tile.detail }}</dd>
              }
            </div>
          }
        </dl>
      }

      @if (report.highlights.length) {
        <vt-card>
          <h2 class="text-base font-semibold">Ce qui a marché</h2>
          <ul class="flex flex-col gap-2.5">
            @for (highlight of report.highlights; track highlight) {
              <li class="flex items-start gap-2.5 text-sm text-ink-2">
                <span
                  class="mt-px flex size-[18px] shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary"
                  aria-hidden="true"
                  ><ng-icon name="lucideCheck" size="11"
                /></span>
                {{ highlight }}
              </li>
            }
          </ul>
        </vt-card>
      }

      @if (report.advices.length) {
        <vt-card>
          <h2 class="text-base font-semibold">Les conseils de ce rapport</h2>
          <ol class="flex flex-col divide-y divide-line-soft">
            @for (advice of report.advices; track advice.id; let index = $index) {
              <li class="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-start">
                <vt-icon-tile [icon]="tile(advice).icon" [tone]="tile(advice).tone" />
                <div class="flex min-w-0 flex-1 flex-col gap-1.5">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="text-[15px] font-semibold"
                      >{{ index + 1 }}. {{ advice.title }}</span
                    >
                    <vt-badge [tone]="badges[advice.status].tone">{{
                      badges[advice.status].label
                    }}</vt-badge>
                  </div>
                  <p class="text-sm leading-[1.55] text-ink-2">{{ advice.body }}</p>
                </div>
                @if (advice.status === 'TODO' && link(advice); as action) {
                  <a vtButton size="sm" [routerLink]="action.link">{{ action.label }}</a>
                }
              </li>
            }
          </ol>
        </vt-card>
      }
    } @else if (error()) {
      <vt-card>
        <p class="text-sm text-ink-2">{{ error() }}</p>
        <div><a vtButton variant="secondary" routerLink="/conseils">Retour aux conseils</a></div>
      </vt-card>
    } @else {
      <p class="text-sm text-muted" aria-live="polite">Chargement…</p>
    }
  `,
})
export class ReportPage {
  private readonly api = inject(AdviceApi);
  private readonly site = inject(SiteContext);

  /** Paramètre de route `:reportId`. */
  readonly reportId = input.required<string>();

  protected readonly badges = STATUS_BADGES;
  protected readonly ofMonth = ofMonth;
  protected readonly report = signal<ReportDetail | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly monthLabel = computed(() => {
    const report = this.report();
    return report ? reportMonthLabel(report.month).toLowerCase() : '';
  });
  protected readonly tiles = computed(() => reportTiles(this.report()?.metrics ?? {}));
  protected readonly sentText = computed(() => {
    const sentAt = this.report()?.sentAt;
    return sentAt
      ? `Envoyé par e-mail le ${frenchDate(new Date(sentAt), 'long')}.`
      : 'Rapport mensuel de votre site.';
  });

  constructor() {
    effect(() => {
      const siteId = this.site.siteId();
      const reportId = this.reportId();
      if (siteId) void this.load(siteId, reportId);
    });
  }

  private async load(siteId: string, reportId: string): Promise<void> {
    this.error.set(null);
    try {
      this.report.set(await this.api.report(siteId, reportId));
    } catch (error) {
      this.report.set(null);
      this.error.set(apiErrorMessage(error, 'Ce rapport est introuvable.'));
    }
  }

  protected tile(advice: ReportDetail['advices'][number]) {
    return adviceTile(advice);
  }

  protected link(advice: ReportDetail['advices'][number]) {
    return adviceLink(advice.action);
  }
}
