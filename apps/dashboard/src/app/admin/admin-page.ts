import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  ADMIN_ERRORS,
  type AdminOverviewResponse,
  type AdminSubscriber,
  formatCsvEuros,
  PLAN_DETAILS,
  PLAN_IDS,
  PLAN_MONTHLY_PRICE_CENTS,
  type PlanId,
  type SubscriptionStatus,
} from '@vitrio/shared-types';
import {
  Badge,
  Button,
  Card,
  DataTable,
  DataTableCell,
  type DataTableColumn,
  KpiCard,
  PageHeader,
  SegmentedControl,
  Select,
  TextInput,
  type Tone,
} from '@vitrio/ui';
import { formatEuros, formatInteger } from '../core/format';
import { apiErrorMessage } from '../core/http-errors';
import { AdminApi } from './admin-api';
import { ExportButtons, type ExportData } from './export-buttons';
import { AdminInvoices } from './invoices';
import { PromoCodes } from './promo-codes';

type Tab = 'overview' | 'subscribers' | 'invoices' | 'promos';
type StatusFilter = 'all' | 'active' | 'late' | 'ended';

const STATUS_BADGES: Readonly<Record<SubscriptionStatus, { label: string; tone: Tone }>> = {
  ACTIVE: { label: 'Actif', tone: 'green' },
  TRIALING: { label: 'Essai', tone: 'blue' },
  PAST_DUE: { label: 'Paiement en retard', tone: 'amber' },
  UNPAID: { label: 'Impayé', tone: 'red' },
  PAUSED: { label: 'En pause', tone: 'neutral' },
  INCOMPLETE: { label: 'Paiement en cours', tone: 'neutral' },
  INCOMPLETE_EXPIRED: { label: 'Paiement abandonné', tone: 'neutral' },
  CANCELED: { label: 'Résilié', tone: 'neutral' },
};

const STATUS_FILTERS: Readonly<Record<StatusFilter, readonly SubscriptionStatus[] | null>> = {
  all: null,
  active: ['ACTIVE', 'TRIALING'],
  late: ['PAST_DUE', 'UNPAID'],
  ended: ['CANCELED', 'INCOMPLETE_EXPIRED'],
};

const euros = (cents: number) => formatEuros(cents, { round: true });
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('fr-FR') : '');

/**
 * Espace d'administration de Vitrio (chef d'entreprise) : chiffres de l'activité, abonnés,
 * codes promo. Hors du cadre du tableau de bord client ; l'API refuse (404) tout compte
 * hors de `ADMIN_EMAILS`, et l'écran renvoie alors à l'accueil.
 */
@Component({
  selector: 'vt-admin-page',
  imports: [
    RouterLink,
    AdminInvoices,
    ExportButtons,
    Badge,
    Button,
    Card,
    DataTable,
    DataTableCell,
    KpiCard,
    PageHeader,
    PromoCodes,
    SegmentedControl,
    Select,
    TextInput,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-h-dvh bg-background' },
  template: `
    <header class="border-b border-line bg-surface print:hidden">
      <div class="mx-auto flex max-w-[1180px] items-center justify-between gap-4 px-5 py-3">
        <p class="font-display text-lg font-bold tracking-tight text-ink">
          Vitrio <span class="ml-1 font-sans text-sm font-medium text-muted">Administration</span>
        </p>
        <a vtButton variant="ghost" size="sm" routerLink="/">Espace client</a>
      </div>
    </header>

    <main class="mx-auto flex max-w-[1180px] flex-col gap-[22px] px-5 py-7">
      <vt-page-header
        title="Administration"
        subtitle="L’activité de Vitrio : revenus, abonnés et codes promo."
      >
        <vt-segmented-control
          class="print:hidden"
          aria-label="Rubrique"
          [options]="tabs"
          [(value)]="tab"
        />
      </vt-page-header>

      @if (error()) {
        <p
          class="rounded-field bg-danger-soft px-3.5 py-2.5 text-[13px] font-medium text-danger-ink"
          role="alert"
        >
          {{ error() }}
        </p>
      }

      @if (locked()) {
        <vt-card class="max-w-[420px]">
          <form
            class="flex flex-col gap-3"
            (submit)="$event.preventDefault(); unlock(otp.value); otp.value = ''"
          >
            <label for="admin-otp" class="text-sm font-semibold text-ink"
              >Code de votre application d’authentification</label
            >
            <input
              #otp
              vtInput
              id="admin-otp"
              inputmode="numeric"
              autocomplete="one-time-code"
              pattern="[0-9]{6}"
              maxlength="6"
              required
            />
            <button vtButton type="submit">Déverrouiller</button>
          </form>
        </vt-card>
      } @else {
        @switch (tab()) {
          @case ('overview') {
            @if (overview(); as data) {
              <vt-export-buttons
                class="self-end"
                name="vitrio-activite"
                [data]="overviewExport()"
              />
              <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <vt-kpi-card
                  label="Revenu mensuel récurrent (HT)"
                  [value]="euros(data.mrrCents)"
                  [caption]="'Soit ' + euros(data.mrrCents * 12) + ' par an, au prix catalogue'"
                />
                <vt-kpi-card
                  label="Abonnés"
                  [value]="integer(data.subscribers)"
                  [caption]="
                    data.byInterval.MONTH + ' en mensuel, ' + data.byInterval.YEAR + ' en annuel'
                  "
                />
                <vt-kpi-card
                  label="Encaissé ce mois (HT)"
                  [value]="euros(monthRevenue())"
                  [bars]="revenueBars()"
                  caption="Factures payées, 12 derniers mois"
                />
                <vt-kpi-card
                  label="Nouveaux abonnés, 30 jours"
                  [value]="integer(data.newLast30Days)"
                  [caption]="data.onboarding + ' inscriptions commencées, pas terminées'"
                />
                <vt-kpi-card
                  label="Résiliations, 30 jours"
                  [value]="integer(data.canceledLast30Days)"
                  [caption]="data.canceling + ' résiliations programmées en fin de période'"
                  tone="amber"
                />
                <vt-kpi-card
                  label="Paiements en retard"
                  [value]="integer(data.pastDue)"
                  caption="Relances de Stripe en cours"
                  tone="amber"
                />
              </div>

              <div class="grid gap-4 lg:grid-cols-2">
                <vt-card title="Abonnés par formule" subtitle="Abonnements qui donnent accès">
                  <ul class="mt-4 flex flex-col gap-3.5">
                    @for (plan of plans; track plan) {
                      <li class="flex flex-col gap-1.5">
                        <div class="flex items-baseline justify-between gap-3 text-sm">
                          <span class="font-semibold text-ink">{{ details[plan].label }}</span>
                          <span class="text-muted">
                            {{ data.byPlan[plan] }} ({{ share(data, plan) }} %)
                          </span>
                        </div>
                        <div class="h-2 rounded-full bg-background" aria-hidden="true">
                          <div
                            class="h-2 rounded-full bg-primary"
                            [style.width.%]="share(data, plan)"
                          ></div>
                        </div>
                      </li>
                    }
                  </ul>
                </vt-card>

                <vt-card title="Revenus encaissés par mois" subtitle="Factures payées, hors taxes">
                  <ul class="mt-4 flex flex-col gap-2">
                    @for (row of revenueRows(); track row.month) {
                      <li class="grid grid-cols-[72px_1fr_84px] items-center gap-3 text-[13px]">
                        <span class="text-muted">{{ row.label }}</span>
                        <span class="h-2 rounded-full bg-background" aria-hidden="true">
                          <span
                            class="block h-2 rounded-full bg-primary"
                            [style.width.%]="row.percent"
                          ></span>
                        </span>
                        <span class="text-right font-medium text-ink tabular-nums">{{
                          euros(row.amountExclTaxCents)
                        }}</span>
                      </li>
                    }
                  </ul>
                </vt-card>
              </div>
            } @else if (!error()) {
              <p class="text-sm text-muted">Chargement…</p>
            }
          }
          @case ('subscribers') {
            <div class="flex flex-wrap items-center gap-3">
              <input
                vtInput
                class="max-w-xs print:hidden"
                type="search"
                aria-label="Rechercher un abonné"
                placeholder="Nom, e-mail ou site"
                [value]="search()"
                (input)="search.set($any($event.target).value)"
              />
              <select
                vtSelect
                class="w-auto print:hidden"
                aria-label="Formule"
                [value]="planFilter()"
                (change)="planFilter.set($any($event.target).value)"
              >
                <option value="all">Toutes les formules</option>
                @for (plan of plans; track plan) {
                  <option [value]="plan">{{ details[plan].label }}</option>
                }
              </select>
              <vt-segmented-control
                class="print:hidden"
                aria-label="Statut"
                [options]="statusFilters"
                [(value)]="statusFilter"
              />
              <p class="ml-auto text-[13px] text-muted" aria-live="polite">
                {{ filtered().length }} abonnements
              </p>
              <vt-export-buttons name="vitrio-abonnes" [data]="subscribersExport()" />
            </div>
            @if (subscribers()) {
              <vt-data-table
                caption="Abonnés"
                emptyLabel="Aucun abonnement ne correspond."
                [columns]="columns"
                [rows]="filtered()"
                [trackBy]="trackBySite"
              >
                <ng-template vtCell="site" [vtCellRows]="filtered()" let-row>
                  <span class="block font-semibold">{{ row.siteName }}</span>
                  <span class="block text-xs text-faint">{{ row.slug }}</span>
                </ng-template>
                <ng-template vtCell="owner" [vtCellRows]="filtered()" let-row>
                  <span class="block">{{ row.ownerName ?? 'Compte supprimé' }}</span>
                  @if (row.ownerEmail) {
                    <a
                      class="block text-xs text-primary-dark underline-offset-2 hover:underline"
                      [href]="'mailto:' + row.ownerEmail"
                      >{{ row.ownerEmail }}</a
                    >
                  }
                </ng-template>
                <ng-template vtCell="plan" [vtCellRows]="filtered()" let-row>
                  <span class="block font-semibold">{{ details[row.plan].label }}</span>
                  <span class="block text-xs text-faint">{{
                    row.interval === 'YEAR' ? 'Annuel' : 'Mensuel'
                  }}</span>
                </ng-template>
                <ng-template vtCell="status" [vtCellRows]="filtered()" let-row>
                  <vt-badge [tone]="badges[row.status].tone">{{
                    badges[row.status].label
                  }}</vt-badge>
                  @if (row.cancelAtPeriodEnd && row.status !== 'CANCELED') {
                    <span class="mt-1 block text-xs text-faint">Résiliation programmée</span>
                  }
                </ng-template>
                <ng-template vtCell="actions" [vtCellRows]="filtered()" let-row>
                  <button
                    vtButton
                    variant="secondary"
                    size="sm"
                    class="print:hidden"
                    [attr.aria-label]="'Factures de ' + row.siteName"
                    (click)="showInvoices(row)"
                  >
                    Factures
                  </button>
                </ng-template>
              </vt-data-table>
            } @else if (!error()) {
              <p class="text-sm text-muted">Chargement…</p>
            }
          }
          @case ('invoices') {
            <vt-admin-invoices [(site)]="invoiceSite" />
          }
          @case ('promos') {
            <vt-promo-codes />
          }
        }
      }
    </main>
  `,
})
export class AdminPage {
  private readonly api = inject(AdminApi);
  private readonly router = inject(Router);

  protected readonly plans = PLAN_IDS;
  protected readonly details = PLAN_DETAILS;
  protected readonly badges = STATUS_BADGES;
  protected readonly euros = euros;
  protected readonly integer = formatInteger;

  protected readonly tabs = [
    { value: 'overview' as const, label: 'Vue d’ensemble' },
    { value: 'subscribers' as const, label: 'Abonnés' },
    { value: 'invoices' as const, label: 'Factures' },
    { value: 'promos' as const, label: 'Codes promo' },
  ];
  protected readonly statusFilters = [
    { value: 'all' as const, label: 'Tous' },
    { value: 'active' as const, label: 'Actifs' },
    { value: 'late' as const, label: 'En retard' },
    { value: 'ended' as const, label: 'Terminés' },
  ];
  protected readonly tab = signal<Tab>('overview');
  protected readonly statusFilter = signal<StatusFilter>('all');
  protected readonly planFilter = signal<PlanId | 'all'>('all');
  protected readonly search = signal('');
  /** Client dont l'onglet Factures montre (et crée) les factures. */
  protected readonly invoiceSite = signal<{ id: string; name: string } | null>(null);

  protected readonly overview = signal<AdminOverviewResponse | null>(null);
  protected readonly subscribers = signal<AdminSubscriber[] | null>(null);
  protected readonly error = signal<string | null>(null);
  /** Second facteur attendu : rien d'autre n'est affiché. */
  protected readonly locked = signal(false);

  protected readonly monthRevenue = computed(
    () => this.overview()?.revenueByMonth.at(-1)?.amountExclTaxCents ?? 0,
  );
  protected readonly revenueBars = computed(
    () => this.overview()?.revenueByMonth.map((row) => row.amountExclTaxCents) ?? [],
  );
  protected readonly revenueRows = computed(() => {
    const rows = this.overview()?.revenueByMonth ?? [];
    const max = Math.max(1, ...rows.map((row) => row.amountExclTaxCents));
    // Du mois en cours au plus ancien : le plus récent en haut.
    return rows
      .map((row) => ({
        ...row,
        label: new Date(`${row.month}-15T12:00:00Z`).toLocaleDateString('fr-FR', {
          month: 'short',
          year: '2-digit',
        }),
        percent: (row.amountExclTaxCents / max) * 100,
      }))
      .reverse();
  });

  protected readonly filtered = computed(() => {
    const statuses = STATUS_FILTERS[this.statusFilter()];
    const plan = this.planFilter();
    const query = this.search().trim().toLowerCase();
    return (this.subscribers() ?? []).filter(
      (row) =>
        (!statuses || statuses.includes(row.status)) &&
        (plan === 'all' || row.plan === plan) &&
        (!query ||
          [row.siteName, row.slug, row.ownerName, row.ownerEmail].some((value) =>
            value?.toLowerCase().includes(query),
          )),
    );
  });

  protected readonly columns: readonly DataTableColumn<AdminSubscriber>[] = [
    { key: 'site', header: 'Site' },
    { key: 'owner', header: 'Propriétaire' },
    { key: 'plan', header: 'Formule' },
    {
      key: 'price',
      header: 'Prix HT',
      align: 'right',
      value: (row) =>
        row.interval === 'YEAR'
          ? `${euros(PLAN_MONTHLY_PRICE_CENTS[row.plan] * 10)} / an`
          : `${euros(PLAN_MONTHLY_PRICE_CENTS[row.plan])} / mois`,
    },
    { key: 'status', header: 'Statut' },
    { key: 'since', header: 'Abonné depuis', value: (row) => day(row.subscribedAt) },
    { key: 'renewal', header: 'Prochaine échéance', value: (row) => day(row.currentPeriodEnd) },
    { key: 'actions', header: '', align: 'right' },
  ];
  protected readonly trackBySite = (row: AdminSubscriber) => row.siteId;

  protected readonly subscribersExport = computed<ExportData>(() => ({
    headers: [
      'Site',
      'Adresse',
      'Propriétaire',
      'E-mail',
      'Formule',
      'Période',
      'Statut',
      'Abonné depuis',
      'Prochaine échéance',
      'Résiliation programmée',
    ],
    rows: this.filtered().map((row) => [
      row.siteName,
      row.slug,
      row.ownerName ?? '',
      row.ownerEmail ?? '',
      PLAN_DETAILS[row.plan].label,
      row.interval === 'YEAR' ? 'Annuel' : 'Mensuel',
      STATUS_BADGES[row.status].label,
      day(row.subscribedAt),
      day(row.currentPeriodEnd),
      row.cancelAtPeriodEnd ? 'Oui' : 'Non',
    ]),
    json: this.filtered(),
  }));

  protected readonly overviewExport = computed<ExportData>(() => {
    const data = this.overview();
    if (!data) return { headers: [], rows: [], json: null };
    return {
      headers: ['Indicateur', 'Valeur'],
      rows: [
        ['Revenu mensuel récurrent HT (€)', formatCsvEuros(data.mrrCents)],
        ['Abonnés', String(data.subscribers)],
        ...PLAN_IDS.map((plan) => [
          `Abonnés ${PLAN_DETAILS[plan].label}`,
          String(data.byPlan[plan]),
        ]),
        ['Abonnés en mensuel', String(data.byInterval.MONTH)],
        ['Abonnés en annuel', String(data.byInterval.YEAR)],
        ['Nouveaux abonnés, 30 jours', String(data.newLast30Days)],
        ['Résiliations, 30 jours', String(data.canceledLast30Days)],
        ['Résiliations programmées', String(data.canceling)],
        ['Paiements en retard', String(data.pastDue)],
        ['Inscriptions non terminées', String(data.onboarding)],
        ...data.revenueByMonth.map((row) => [
          `Encaissé HT ${row.month} (€)`,
          formatCsvEuros(row.amountExclTaxCents),
        ]),
      ],
      json: data,
    };
  });

  constructor() {
    void this.load();
  }

  protected showInvoices(row: AdminSubscriber): void {
    this.invoiceSite.set({ id: row.siteId, name: row.siteName });
    this.tab.set('invoices');
  }

  protected share(data: AdminOverviewResponse, plan: PlanId): number {
    return data.subscribers ? Math.round((data.byPlan[plan] / data.subscribers) * 100) : 0;
  }

  protected async unlock(code: string): Promise<void> {
    this.error.set(null);
    try {
      await this.api.unlock(code);
      this.locked.set(false);
      await this.load();
    } catch (error) {
      this.error.set(apiErrorMessage(error, 'Code refusé. Réessayez.'));
    }
  }

  private async load(): Promise<void> {
    try {
      const [overview, subscribers] = await Promise.all([
        this.api.overview(),
        this.api.subscribers(),
      ]);
      this.overview.set(overview);
      this.subscribers.set(subscribers);
    } catch (error) {
      // 404 : ce compte n'est pas administrateur, l'espace n'existe pas pour lui.
      if ((error as { status?: number }).status === 404) {
        void this.router.navigateByUrl('/');
        return;
      }
      const code = (error as { error?: { code?: string } | null }).error?.code;
      if (code === ADMIN_ERRORS.otpRequired) {
        this.locked.set(true);
        return;
      }
      this.error.set(apiErrorMessage(error, 'Les chiffres n’ont pas pu être chargés.'));
    }
  }
}
