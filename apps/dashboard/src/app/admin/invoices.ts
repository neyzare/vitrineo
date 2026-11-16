import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, model, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  type AdminInvoice,
  formatCsvEuros,
  INVOICE_DESCRIPTION_MAX,
  type InvoiceStatus,
  VAT_RATE,
} from '@vitrio/shared-types';
import {
  Badge,
  Button,
  Card,
  DataTable,
  DataTableCell,
  type DataTableColumn,
  Field,
  TextInput,
  type Tone,
} from '@vitrio/ui';
import { formatEuros } from '../core/format';
import { apiErrorMessage } from '../core/http-errors';
import { AdminApi } from './admin-api';
import { ExportButtons, type ExportData } from './export-buttons';

const BADGES: Readonly<Record<InvoiceStatus, { label: string; tone: Tone }>> = {
  PAID: { label: 'Payée', tone: 'green' },
  OPEN: { label: 'À payer', tone: 'amber' },
  UNCOLLECTIBLE: { label: 'Impayée', tone: 'red' },
  DRAFT: { label: 'Brouillon', tone: 'neutral' },
  VOID: { label: 'Annulée', tone: 'neutral' },
};

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('fr-FR') : '');

/**
 * Factures : celles de tous les clients, ou d'un seul (`site`, choisi depuis la liste des
 * abonnés). Pour un client choisi : création d'une facture ponctuelle, émise par Stripe.
 */
@Component({
  selector: 'vt-admin-invoices',
  imports: [
    ReactiveFormsModule,
    Badge,
    Button,
    Card,
    DataTable,
    DataTableCell,
    ExportButtons,
    Field,
    TextInput,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-[22px]' },
  template: `
    @if (site(); as client) {
      <vt-card
        class="print:hidden"
        [title]="'Nouvelle facture pour ' + client.name"
        subtitle="Prestation hors abonnement. Stripe émet la facture (numéro, TVA de 20 %), payable en ligne sous 30 jours."
      >
        <form class="mt-5 flex flex-col gap-4" [formGroup]="form" (ngSubmit)="create(client)">
          <div class="grid gap-4 sm:grid-cols-[1fr_200px]">
            <vt-field label="Libellé de la prestation" controlId="invoice-description">
              <input
                vtInput
                id="invoice-description"
                placeholder="Création d’une page supplémentaire"
                formControlName="description"
                [attr.maxlength]="descriptionMax"
              />
            </vt-field>
            <vt-field label="Montant (€ HT)" controlId="invoice-amount">
              <input
                vtInput
                id="invoice-amount"
                type="number"
                inputmode="decimal"
                min="1"
                step="0.01"
                formControlName="amount"
              />
            </vt-field>
          </div>
          <div class="flex flex-wrap items-center justify-between gap-3">
            <label class="flex min-h-11 items-center gap-2.5 text-sm text-ink-2">
              <input type="checkbox" class="size-4 accent-primary" formControlName="send" />
              Envoyer la facture au client par e-mail
            </label>
            <div class="flex items-center gap-3">
              <p class="text-[13px] text-muted" aria-live="polite">Soit {{ total() }} TTC</p>
              <button vtButton type="submit" [disabled]="form.invalid || saving()">
                Émettre la facture
              </button>
            </div>
          </div>
        </form>
      </vt-card>
    }

    @if (error()) {
      <p
        class="rounded-field bg-danger-soft px-3.5 py-2.5 text-[13px] font-medium text-danger-ink"
        role="alert"
      >
        {{ error() }}
      </p>
    }

    <div class="flex flex-wrap items-center gap-3">
      @if (site(); as client) {
        <p class="text-sm text-ink-2">
          Factures de <strong class="font-semibold text-ink">{{ client.name }}</strong>
        </p>
        <button vtButton variant="ghost" size="sm" class="print:hidden" (click)="site.set(null)">
          Voir tous les clients
        </button>
      } @else {
        <p class="text-sm text-ink-2">
          Factures de tous les clients. Pour un seul client, ou pour lui créer une facture : onglet
          Abonnés, bouton « Factures ».
        </p>
      }
      <p class="ml-auto text-[13px] text-muted" aria-live="polite">
        {{ filtered().length }} factures, {{ totalExclTax() }} HT
      </p>
      <vt-export-buttons [name]="exportName()" [data]="exportData()" />
    </div>

    @if (invoices()) {
      <vt-data-table
        caption="Factures"
        emptyLabel="Aucune facture."
        [columns]="columns"
        [rows]="filtered()"
        [trackBy]="trackById"
      >
        <ng-template vtCell="status" [vtCellRows]="filtered()" let-row>
          <vt-badge [tone]="badges[row.status].tone">{{ badges[row.status].label }}</vt-badge>
        </ng-template>
        <ng-template vtCell="pdf" [vtCellRows]="filtered()" let-row>
          @if (row.pdfUrl) {
            <a
              vtButton
              variant="secondary"
              size="sm"
              class="print:hidden"
              target="_blank"
              rel="noopener"
              [href]="row.pdfUrl"
              [attr.aria-label]="'Facture ' + (row.number ?? '') + ' en PDF'"
              >PDF</a
            >
          }
        </ng-template>
      </vt-data-table>
    } @else if (!error()) {
      <p class="text-sm text-muted">Chargement…</p>
    }
  `,
})
export class AdminInvoices {
  /** Client dont on voit (et crée) les factures ; `null` : tous les clients. */
  readonly site = model<{ id: string; name: string } | null>(null);

  private readonly api = inject(AdminApi);
  private readonly window = inject(DOCUMENT).defaultView;

  protected readonly badges = BADGES;
  protected readonly descriptionMax = INVOICE_DESCRIPTION_MAX;
  protected readonly form = inject(NonNullableFormBuilder).group({
    description: ['', [Validators.required, Validators.maxLength(INVOICE_DESCRIPTION_MAX)]],
    amount: [null as number | null, [Validators.required, Validators.min(1)]],
    send: [true],
  });

  protected readonly invoices = signal<AdminInvoice[] | null>(null);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly filtered = computed(() => {
    const siteId = this.site()?.id;
    return (this.invoices() ?? []).filter((invoice) => !siteId || invoice.siteId === siteId);
  });
  /** Total des factures affichées, hors factures annulées. */
  protected readonly totalExclTax = computed(() =>
    formatEuros(
      this.filtered()
        .filter((invoice) => invoice.status !== 'VOID')
        .reduce((sum, invoice) => sum + invoice.amountExclTaxCents, 0),
    ),
  );
  protected readonly exportName = computed(() => {
    const client = this.site()
      ?.name.toLowerCase()
      .replace(/[^a-z0-9]+/g, '-');
    return client ? `vitrio-factures-${client}` : 'vitrio-factures';
  });
  protected readonly exportData = computed<ExportData>(() => ({
    headers: [
      'Numéro',
      'Client',
      'Émise le',
      'Payée le',
      'Montant HT (€)',
      'TVA (€)',
      'Montant TTC (€)',
      'Statut',
    ],
    rows: this.filtered().map((invoice) => [
      invoice.number ?? '',
      invoice.siteName,
      day(invoice.issuedAt),
      day(invoice.paidAt),
      formatCsvEuros(invoice.amountExclTaxCents),
      formatCsvEuros(invoice.taxCents),
      formatCsvEuros(invoice.amountInclTaxCents),
      BADGES[invoice.status].label,
    ]),
    json: this.filtered(),
  }));

  protected readonly columns: readonly DataTableColumn<AdminInvoice>[] = [
    { key: 'number', header: 'Numéro', value: (row) => row.number ?? 'En cours' },
    { key: 'client', header: 'Client', value: (row) => row.siteName },
    { key: 'issued', header: 'Émise le', value: (row) => day(row.issuedAt) },
    {
      key: 'excl',
      header: 'Montant HT',
      align: 'right',
      value: (row) => formatEuros(row.amountExclTaxCents),
    },
    {
      key: 'incl',
      header: 'Montant TTC',
      align: 'right',
      value: (row) => formatEuros(row.amountInclTaxCents),
    },
    { key: 'status', header: 'Statut' },
    { key: 'pdf', header: '', align: 'right' },
  ];
  protected readonly trackById = (row: AdminInvoice) => row.id;

  constructor() {
    void this.load();
  }

  protected total(): string {
    const cents = Math.round((this.form.controls.amount.value ?? 0) * 100);
    return formatEuros(Math.round(cents * (1 + VAT_RATE)));
  }

  protected async create(client: { id: string; name: string }): Promise<void> {
    if (this.form.invalid || this.saving()) return;
    const { description, amount, send } = this.form.getRawValue();
    const amountExclTaxCents = Math.round((amount ?? 0) * 100);
    // Une facture émise ne se supprime pas (avoir dans Stripe) : confirmation explicite.
    const question = `Émettre une facture de ${formatEuros(amountExclTaxCents)} HT pour ${client.name}${send ? ', envoyée par e-mail' : ''} ? Une facture émise ne peut plus être supprimée.`;
    if (!this.window?.confirm(question)) return;
    this.saving.set(true);
    this.error.set(null);
    try {
      const created = await this.api.createInvoice(client.id, {
        description: description.trim(),
        amountExclTaxCents,
        send,
      });
      this.invoices.update((invoices) => [created, ...(invoices ?? [])]);
      this.form.reset();
    } catch (error) {
      this.error.set(apiErrorMessage(error, 'La facture n’a pas pu être émise.'));
    } finally {
      this.saving.set(false);
    }
  }

  private async load(): Promise<void> {
    try {
      this.invoices.set(await this.api.invoices());
    } catch (error) {
      this.error.set(apiErrorMessage(error, 'Les factures n’ont pas pu être chargées.'));
    }
  }
}
