import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  type AdminPromoCode,
  type BillingInterval,
  PLAN_DETAILS,
  PLAN_IDS,
  PLAN_PRICE_CENTS,
  type PlanId,
  PROMO_CODE_PATTERN,
  PROMO_MAX_MONTHS,
  promoDiscount,
  type PromoOffer,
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
  Select,
  TextInput,
} from '@vitrio/ui';
import { formatEuros } from '../core/format';
import { apiErrorMessage } from '../core/http-errors';
import { AdminApi } from './admin-api';

const euros = (cents: number) => formatEuros(cents, { round: true });

/** « 3 mois à 1 € - Pro mensuel ». */
export function offerLabel(offer: PromoOffer): string {
  const period = offer.interval === 'YEAR' ? 'annuel' : 'mensuel';
  return `${offer.months} mois à ${euros(offer.priceCents)} - ${PLAN_DETAILS[offer.plan].label} ${period}`;
}

/** Ce que le client paiera, en clair (aperçu avant de créer le code). `null` : pas une remise. */
export function offerPreview(offer: PromoOffer): string | null {
  const discount = promoDiscount(offer);
  if (!discount) return null;
  const price = PLAN_PRICE_CENTS[offer.plan][offer.interval];
  if (offer.interval === 'MONTH') {
    const ttc = euros(Math.round(offer.priceCents * (1 + VAT_RATE)));
    return `${offer.months} mois à ${euros(offer.priceCents)} HT (${ttc} TTC) au lieu de ${euros(price)} HT, puis ${euros(price)} HT par mois.`;
  }
  return `Première année à ${euros(price - discount.amountOffCents)} HT au lieu de ${euros(price)} HT (${offer.months} mois comptés à ${euros(offer.priceCents)}), puis ${euros(price)} HT par an.`;
}

/**
 * Codes promo : création d'une offre (« N mois à X € » sur une formule) et liste des codes
 * avec leurs utilisations. Les codes vivent dans Stripe ; le client saisit le sien sur la page
 * de paiement.
 */
@Component({
  selector: 'vt-promo-codes',
  imports: [
    ReactiveFormsModule,
    Badge,
    Button,
    Card,
    DataTable,
    DataTableCell,
    Field,
    Select,
    TextInput,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-[22px]' },
  template: `
    <vt-card
      title="Créer un code promo"
      subtitle="Le client saisit le code sur la page de paiement. Un code vaut pour une formule et une période."
    >
      <form class="mt-5 flex flex-col gap-4" [formGroup]="form" (ngSubmit)="create()">
        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <vt-field
            label="Code"
            controlId="promo-code"
            hint="Lettres, chiffres et tirets."
            [error]="codeError()"
            #code
          >
            <input
              vtInput
              id="promo-code"
              class="uppercase"
              autocomplete="off"
              placeholder="BIENVENUE"
              formControlName="code"
              [attr.aria-describedby]="code.describedBy()"
              [attr.aria-invalid]="codeError() ? 'true' : null"
            />
          </vt-field>
          <vt-field label="Formule" controlId="promo-plan">
            <select vtSelect id="promo-plan" formControlName="plan">
              @for (plan of plans; track plan) {
                <option [value]="plan">{{ details[plan].label }}</option>
              }
            </select>
          </vt-field>
          <vt-field label="Période" controlId="promo-interval">
            <select vtSelect id="promo-interval" formControlName="interval">
              <option value="MONTH">Mensuel</option>
              <option value="YEAR">Annuel</option>
            </select>
          </vt-field>
          <vt-field label="Prix par mois pendant l’offre (€ HT)" controlId="promo-price">
            <input
              vtInput
              id="promo-price"
              type="number"
              inputmode="decimal"
              min="0"
              step="0.01"
              formControlName="price"
            />
          </vt-field>
          <vt-field label="Nombre de mois à ce prix" controlId="promo-months">
            <input
              vtInput
              id="promo-months"
              type="number"
              inputmode="numeric"
              min="1"
              [max]="maxMonths"
              step="1"
              formControlName="months"
            />
          </vt-field>
          <vt-field
            label="Utilisations maximum"
            controlId="promo-max"
            hint="Vide : sans limite."
            #max
          >
            <input
              vtInput
              id="promo-max"
              type="number"
              inputmode="numeric"
              min="1"
              step="1"
              formControlName="maxRedemptions"
              [attr.aria-describedby]="max.describedBy()"
            />
          </vt-field>
          <vt-field
            label="Valable jusqu’au"
            controlId="promo-expires"
            hint="Vide : sans date de fin."
            #expires
          >
            <input
              vtInput
              id="promo-expires"
              type="date"
              [min]="today"
              formControlName="expiresOn"
              [attr.aria-describedby]="expires.describedBy()"
            />
          </vt-field>
          <label class="flex min-h-11 items-center gap-2.5 self-end text-sm text-ink-2">
            <input
              type="checkbox"
              class="size-4 accent-primary"
              formControlName="newCustomersOnly"
            />
            Nouveaux clients seulement
          </label>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-3" aria-live="polite">
          @if (preview(); as text) {
            <p class="rounded-field bg-primary-soft px-3.5 py-2.5 text-[13px] text-primary-dark">
              {{ text }}
            </p>
          } @else {
            <p class="rounded-field bg-danger-soft px-3.5 py-2.5 text-[13px] text-danger-ink">
              Le prix de l’offre doit être inférieur au prix de la formule.
            </p>
          }
          <button vtButton type="submit" [disabled]="form.invalid || !preview() || saving()">
            Créer le code
          </button>
        </div>
        @if (error()) {
          <p
            class="rounded-field bg-danger-soft px-3.5 py-2.5 text-[13px] font-medium text-danger-ink"
            role="alert"
          >
            {{ error() }}
          </p>
        }
      </form>
    </vt-card>

    @if (codes(); as rows) {
      <vt-data-table
        caption="Codes promo"
        emptyLabel="Aucun code promo pour le moment."
        [columns]="columns"
        [rows]="rows"
        [trackBy]="trackById"
      >
        <ng-template vtCell="code" [vtCellRows]="rows" let-row>
          <span class="font-mono text-[13px] font-semibold select-all">{{ row.code }}</span>
        </ng-template>
        <ng-template vtCell="status" [vtCellRows]="rows" let-row>
          <vt-badge [tone]="row.active ? 'green' : 'neutral'">{{
            row.active ? 'Actif' : 'Inactif'
          }}</vt-badge>
        </ng-template>
        <ng-template vtCell="action" [vtCellRows]="rows" let-row>
          <button
            vtButton
            size="sm"
            [variant]="row.active ? 'danger' : 'secondary'"
            [disabled]="saving()"
            (click)="toggle(row)"
          >
            {{ row.active ? 'Désactiver' : 'Réactiver' }}
          </button>
        </ng-template>
      </vt-data-table>
    } @else if (!error()) {
      <p class="text-sm text-muted">Chargement des codes…</p>
    }
  `,
})
export class PromoCodes {
  private readonly api = inject(AdminApi);

  protected readonly plans = PLAN_IDS;
  protected readonly details = PLAN_DETAILS;
  protected readonly maxMonths = PROMO_MAX_MONTHS;
  protected readonly today = new Date().toISOString().slice(0, 10);

  protected readonly form = inject(NonNullableFormBuilder).group({
    code: ['', [Validators.required]],
    plan: ['essentiel' as PlanId],
    interval: ['MONTH' as BillingInterval],
    price: [1, [Validators.required, Validators.min(0)]],
    months: [1, [Validators.required, Validators.min(1), Validators.max(PROMO_MAX_MONTHS)]],
    maxRedemptions: [null as number | null, [Validators.min(1)]],
    expiresOn: [''],
    newCustomersOnly: [true],
  });
  private readonly value = toSignal(this.form.valueChanges, { initialValue: this.form.value });

  protected readonly codes = signal<AdminPromoCode[] | null>(null);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly codeError = computed(() => {
    const code = (this.value().code ?? '').trim().toUpperCase();
    return code && !PROMO_CODE_PATTERN.test(code)
      ? '3 à 30 caractères : lettres sans accent, chiffres, tirets.'
      : undefined;
  });
  protected readonly preview = computed(() => {
    this.value();
    return offerPreview(this.offer());
  });

  protected readonly columns: readonly DataTableColumn<AdminPromoCode>[] = [
    { key: 'code', header: 'Code' },
    {
      key: 'offer',
      header: 'Offre',
      value: (row) => (row.offer ? offerLabel(row.offer) : 'Créé dans Stripe'),
    },
    {
      key: 'uses',
      header: 'Utilisations',
      value: (row) =>
        row.maxRedemptions ? `${row.timesRedeemed} / ${row.maxRedemptions}` : row.timesRedeemed,
    },
    {
      key: 'expires',
      header: 'Fin de validité',
      value: (row) =>
        row.expiresAt ? new Date(row.expiresAt).toLocaleDateString('fr-FR') : 'Sans limite',
    },
    {
      key: 'audience',
      header: 'Pour',
      value: (row) => (row.newCustomersOnly ? 'Nouveaux clients' : 'Tous'),
    },
    { key: 'status', header: 'État' },
    { key: 'action', header: '', align: 'right' },
  ];
  protected readonly trackById = (row: AdminPromoCode) => row.id;

  constructor() {
    void this.load();
  }

  protected async create(): Promise<void> {
    if (this.form.invalid || this.codeError() || this.saving()) return;
    const { code, maxRedemptions, expiresOn, newCustomersOnly } = this.form.getRawValue();
    await this.run(async () => {
      const created = await this.api.createPromoCode({
        ...this.offer(),
        code: code.trim().toUpperCase(),
        maxRedemptions: maxRedemptions ?? undefined,
        expiresOn: expiresOn || undefined,
        newCustomersOnly,
      });
      this.codes.update((codes) => [created, ...(codes ?? [])]);
      this.form.controls.code.reset();
    });
  }

  protected toggle(row: AdminPromoCode): Promise<void> {
    return this.run(async () => {
      const updated = await this.api.updatePromoCode(row.id, { active: !row.active });
      this.codes.update(
        (codes) => codes?.map((code) => (code.id === updated.id ? updated : code)) ?? null,
      );
    });
  }

  private offer(): PromoOffer {
    const { plan, interval, price, months } = this.form.getRawValue();
    return { plan, interval, priceCents: Math.round((price ?? 0) * 100), months: months ?? 1 };
  }

  private async load(): Promise<void> {
    try {
      this.codes.set(await this.api.promoCodes());
    } catch (error) {
      this.error.set(apiErrorMessage(error, 'Les codes promo n’ont pas pu être chargés.'));
    }
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.saving.set(true);
    this.error.set(null);
    try {
      await action();
    } catch (error) {
      this.error.set(apiErrorMessage(error));
    } finally {
      this.saving.set(false);
    }
  }
}
