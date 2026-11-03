import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import {
  type AdviceItem,
  type AdviceListResponse,
  type AdviceStatus,
  ofMonth,
  type ReportSummary,
} from '@weboria/shared-types';
import { Badge, Button, Card, Chip, IconTile, PageHeader, type Tone } from '@weboria/ui';
import { frenchDate } from '../billing/billing-page';
import { apiErrorMessage } from '../core/http-errors';
import { SiteContext } from '../core/site/site-context';
import { adviceLink, adviceTile } from './advice-actions';
import { AdviceApi } from './advice-api';

const FILTERS: readonly { status: AdviceStatus; label: string }[] = [
  { status: 'TODO', label: 'À faire' },
  { status: 'APPLIED', label: 'Appliqués' },
  { status: 'IGNORED', label: 'Ignorés' },
];

const STATUS_BADGES: Readonly<Record<AdviceStatus, { label: string; tone: Tone }>> = {
  TODO: { label: 'À faire', tone: 'amber' },
  APPLIED: { label: 'Appliqué', tone: 'green' },
  IGNORED: { label: 'Ignoré', tone: 'neutral' },
};

/** « Septembre 2026 », depuis le premier jour du mois. */
export function reportMonthLabel(month: string): string {
  const label = new Intl.DateTimeFormat('fr-FR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${month}T00:00:00Z`));
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/**
 * Écran Conseils IA (maquette AppConseils) : conseils filtrés par statut, avec l'action qui
 * mène au bon écran, puis le dernier rapport mensuel et l'historique des rapports.
 */
@Component({
  selector: 'vt-advice-page',
  imports: [RouterLink, NgIcon, Badge, Button, Card, Chip, IconTile, PageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-[22px]' },
  template: `
    <vt-page-header
      title="Conseils IA"
      subtitle="Chaque mois, l’IA analyse vos visites et vos demandes pour vous proposer des actions concrètes."
    >
      @if (latest(); as report) {
        <a vtButton variant="secondary" size="sm" [routerLink]="['/conseils/rapports', report.id]">
          <ng-icon name="lucideFileText" size="16" aria-hidden="true" />
          Voir le dernier rapport
        </a>
      }
    </vt-page-header>

    <div aria-live="polite" class="contents">
      @if (error()) {
        <p
          class="rounded-field bg-danger-soft px-3.5 py-2.5 text-[13px] font-medium text-danger-ink"
        >
          {{ error() }}
        </p>
      }
    </div>

    <div class="flex flex-col gap-5 lg:flex-row lg:items-start">
      <section class="flex min-w-0 flex-1 flex-col gap-3.5" aria-labelledby="conseils-titre">
        <h2 id="conseils-titre" class="sr-only">Conseils</h2>
        <div class="flex flex-wrap gap-2" role="group" aria-label="Filtrer les conseils">
          @for (filter of filters; track filter.status) {
            <button
              vtChip
              type="button"
              [selected]="status() === filter.status"
              [attr.aria-pressed]="status() === filter.status"
              (click)="status.set(filter.status)"
            >
              {{ filter.label }} ({{ data()?.counts?.[filter.status] ?? 0 }})
            </button>
          }
        </div>

        @if (!data() && !loadError()) {
          <p class="text-sm text-muted" aria-live="polite">Chargement…</p>
        } @else if (loadError()) {
          <vt-card>
            <p class="text-sm text-ink-2">{{ loadError() }}</p>
            <div><button vtButton variant="secondary" (click)="load()">Réessayer</button></div>
          </vt-card>
        } @else if (!visible().length) {
          <vt-card>
            <p class="text-sm text-muted">{{ emptyText() }}</p>
          </vt-card>
        }

        @for (advice of visible(); track advice.id) {
          <article
            class="flex flex-col gap-4 rounded-card border border-line bg-surface p-5 sm:flex-row sm:items-start"
            [attr.aria-labelledby]="'conseil-' + advice.id"
          >
            <vt-icon-tile [icon]="tile(advice).icon" [tone]="tile(advice).tone" size="lg" />
            <div class="flex min-w-0 flex-1 flex-col gap-2">
              <div class="flex flex-wrap items-center gap-2">
                <h3 [id]="'conseil-' + advice.id" class="text-[15px] font-semibold">
                  {{ advice.title }}
                </h3>
                <vt-badge [tone]="badges[advice.status].tone">{{
                  badges[advice.status].label
                }}</vt-badge>
              </div>
              <p class="text-sm leading-[1.55] text-ink-2">{{ advice.body }}</p>
              <p class="flex items-center gap-1.5 text-[13px] text-muted">
                <ng-icon name="lucideTrendingUp" size="14" aria-hidden="true" />
                Effet attendu : {{ lowerFirst(advice.expectedEffect) }}
              </p>
            </div>
            <div class="flex flex-col gap-2 sm:w-[170px] sm:shrink-0">
              @if (link(advice); as action) {
                <a
                  vtButton
                  [variant]="advice.status === 'TODO' ? 'primary' : 'secondary'"
                  size="sm"
                  [routerLink]="action.link"
                >
                  @if (action.icon) {
                    <ng-icon [name]="action.icon" size="14" aria-hidden="true" />
                  }
                  {{ action.label }}
                </a>
              }
              @if (advice.status === 'TODO') {
                <button
                  vtButton
                  variant="secondary"
                  size="sm"
                  [disabled]="busy() === advice.id"
                  [attr.aria-label]="'Marquer comme fait : ' + advice.title"
                  (click)="setStatus(advice, 'APPLIED')"
                >
                  C’est fait
                </button>
                <button
                  vtButton
                  variant="ghost"
                  size="sm"
                  [disabled]="busy() === advice.id"
                  [attr.aria-label]="'Ignorer : ' + advice.title"
                  (click)="setStatus(advice, 'IGNORED')"
                >
                  Ignorer
                </button>
              } @else {
                <button
                  vtButton
                  variant="ghost"
                  size="sm"
                  [disabled]="busy() === advice.id"
                  [attr.aria-label]="'Remettre à faire : ' + advice.title"
                  (click)="setStatus(advice, 'TODO')"
                >
                  Remettre à faire
                </button>
              }
            </div>
          </article>
        }
      </section>

      <aside class="flex flex-col gap-4 lg:w-[360px] lg:shrink-0" aria-label="Rapports mensuels">
        @if (latest(); as report) {
          <div class="flex flex-col gap-3 rounded-card bg-primary-dark p-5">
            <span class="text-[13px] font-semibold text-mint">
              Rapport {{ ofMonth(monthName(report.month)) }}
            </span>
            <p class="font-display text-[22px] leading-[1.2] font-bold text-surface">
              {{ report.headline }}
            </p>
            <p class="text-sm leading-normal text-mint-soft">{{ report.summary }}</p>
            <span class="text-xs text-mint">{{ sentText(report) }}</span>
            <a vtButton variant="white" size="sm" [routerLink]="['/conseils/rapports', report.id]">
              Lire le rapport
            </a>
          </div>
        } @else if (reports()) {
          <vt-card>
            <h2 class="text-base font-semibold">Votre premier rapport</h2>
            <p class="text-sm text-muted">Il arrive le 1er du mois prochain, par e-mail et ici.</p>
          </vt-card>
        }

        @if (previous().length) {
          <vt-card>
            <h2 class="text-base font-semibold">Rapports précédents</h2>
            <ul class="flex flex-col gap-1">
              @for (report of previous(); track report.id; let first = $first) {
                <li>
                  <a
                    class="flex items-center gap-3 rounded-tile p-3 text-ink hover:bg-primary-soft focus-visible:outline-2 focus-visible:outline-primary"
                    [class.bg-primary-soft]="first"
                    [routerLink]="['/conseils/rapports', report.id]"
                  >
                    <vt-icon-tile
                      icon="lucideFile"
                      size="sm"
                      [tone]="first ? 'neutral' : 'primary-soft'"
                    />
                    <span class="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span class="text-sm font-semibold">{{ monthTitle(report.month) }}</span>
                      <span class="text-xs text-muted">{{ reportDetail(report) }}</span>
                    </span>
                    @if (report.sentAt) {
                      <span class="text-xs text-faint">{{ shortDate(report.sentAt) }}</span>
                    }
                  </a>
                </li>
              }
            </ul>
          </vt-card>
        }

        <vt-card>
          <h2 class="text-base font-semibold">Ce que l’IA regarde</h2>
          <p class="text-[13px] leading-[1.55] text-muted">
            Vos statistiques anonymes, vos recherches Google, le statut de vos prospects et vos
            avis. Jamais les coordonnées de vos clients.
          </p>
        </vt-card>
      </aside>
    </div>
  `,
})
export class AdvicePage {
  private readonly api = inject(AdviceApi);
  private readonly site = inject(SiteContext);

  protected readonly filters = FILTERS;
  protected readonly badges = STATUS_BADGES;
  protected readonly ofMonth = ofMonth;
  protected readonly status = signal<AdviceStatus>('TODO');
  protected readonly data = signal<AdviceListResponse | null>(null);
  protected readonly reports = signal<ReportSummary[] | null>(null);
  protected readonly loadError = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal<string | null>(null);

  protected readonly visible = computed(() =>
    (this.data()?.advices ?? []).filter((advice) => advice.status === this.status()),
  );
  protected readonly latest = computed(() => this.reports()?.[0] ?? null);
  protected readonly previous = computed(() => this.reports()?.slice(1) ?? []);
  protected readonly emptyText = computed(() =>
    this.status() === 'TODO'
      ? 'Rien à faire pour le moment : de nouveaux conseils arrivent avec votre rapport mensuel.'
      : this.status() === 'APPLIED'
        ? 'Aucun conseil appliqué pour le moment.'
        : 'Aucun conseil ignoré.',
  );

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    const siteId = this.site.siteId();
    if (!siteId) return;
    this.loadError.set(null);
    try {
      const [advices, reports] = await Promise.all([
        this.api.list(siteId),
        this.api.reports(siteId),
      ]);
      this.data.set(advices);
      this.reports.set(reports.reports);
    } catch (error) {
      this.loadError.set(apiErrorMessage(error, 'Impossible de charger vos conseils.'));
    }
  }

  protected tile(advice: AdviceItem) {
    return adviceTile(advice);
  }

  protected link(advice: AdviceItem) {
    return advice.status === 'IGNORED'
      ? null
      : adviceLink(advice.action, advice.status === 'APPLIED');
  }

  protected async setStatus(advice: AdviceItem, status: AdviceStatus): Promise<void> {
    const siteId = this.site.siteId();
    if (!siteId || this.busy()) return;
    this.busy.set(advice.id);
    this.error.set(null);
    try {
      const updated = await this.api.setStatus(siteId, advice.id, status);
      this.data.update((data) => {
        if (!data) return data;
        const counts = { ...data.counts };
        counts[advice.status] -= 1;
        counts[updated.status] += 1;
        return {
          counts,
          advices: data.advices.map((item) => (item.id === updated.id ? updated : item)),
        };
      });
      // Pastille du menu (conseils à faire).
      this.site.layout.reload();
    } catch (error) {
      this.error.set(apiErrorMessage(error, 'Modification impossible. Réessayez.'));
    } finally {
      this.busy.set(null);
    }
  }

  protected lowerFirst(text: string): string {
    return text.charAt(0).toLowerCase() + text.slice(1);
  }

  protected monthName(month: string): string {
    return reportMonthLabel(month).split(' ')[0]?.toLowerCase() ?? '';
  }

  protected monthTitle(month: string): string {
    return reportMonthLabel(month);
  }

  protected sentText(report: ReportSummary): string {
    return report.sentAt
      ? `Envoyé le ${frenchDate(new Date(report.sentAt), 'long', 'if-other')} par e-mail`
      : 'Pas encore envoyé par e-mail';
  }

  protected shortDate(value: string): string {
    return frenchDate(new Date(value), 'short', 'if-other');
  }

  protected reportDetail(report: ReportSummary): string {
    const parts = [
      report.leads !== null ? `${report.leads} demande${report.leads > 1 ? 's' : ''}` : null,
      report.adviceCount
        ? `${report.adviceCount} conseil${report.adviceCount > 1 ? 's' : ''}`
        : null,
    ].filter(Boolean);
    return parts.length ? parts.join(', ') : 'Premier rapport';
  }
}
