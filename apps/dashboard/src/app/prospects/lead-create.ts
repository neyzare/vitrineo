import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  type OnInit,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  CUSTOMER_TYPE_LABELS,
  CUSTOMER_TYPES,
  type CustomerType,
  LEAD_LIMITS,
  LEAD_STATUS_LABELS,
  LEAD_STATUSES,
  type LeadDetail,
  type LeadStatus,
} from '@weboria/shared-types';
import { Button, Field, Select, Textarea, TextInput, Toggle } from '@weboria/ui';
import { apiErrorMessage } from '../core/http-errors';
import { SiteContext } from '../core/site/site-context';
import { LeadsApi } from './leads-api';

/** Ajout manuel d'un prospect (appel reçu, bouche-à-oreille), dans un tiroir. */
@Component({
  selector: 'vt-lead-create',
  imports: [ReactiveFormsModule, Button, Field, Select, Textarea, TextInput, Toggle],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <form class="flex flex-col gap-[18px]" [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <vt-field label="Nom" controlId="lead-name">
        <input
          vtInput
          id="lead-name"
          autocomplete="off"
          formControlName="name"
          [maxlength]="limits.name"
          [attr.aria-invalid]="invalid('name') || null"
        />
      </vt-field>
      <vt-field
        label="Demande"
        controlId="lead-subject"
        hint="En quelques mots : « Fuite sous l’évier »."
        #subject="vtField"
      >
        <input
          vtInput
          id="lead-subject"
          autocomplete="off"
          formControlName="subject"
          [maxlength]="limits.subject"
          [attr.aria-invalid]="invalid('subject') || null"
          [attr.aria-describedby]="subject.describedBy()"
        />
      </vt-field>
      <div class="grid gap-[18px] sm:grid-cols-2">
        <vt-field label="Téléphone" controlId="lead-phone">
          <input
            vtInput
            id="lead-phone"
            type="tel"
            autocomplete="off"
            formControlName="phone"
            [maxlength]="limits.phone"
          />
        </vt-field>
        <vt-field label="E-mail" controlId="lead-email">
          <input
            vtInput
            id="lead-email"
            type="email"
            autocomplete="off"
            formControlName="email"
            [maxlength]="limits.email"
            [attr.aria-invalid]="invalid('email') || null"
          />
        </vt-field>
        <vt-field label="Ville" controlId="lead-city">
          <input vtInput id="lead-city" formControlName="city" [maxlength]="limits.city" />
        </vt-field>
        <vt-field label="Code postal" controlId="lead-postal-code">
          <input
            vtInput
            id="lead-postal-code"
            inputmode="numeric"
            formControlName="postalCode"
            [maxlength]="limits.postalCode"
          />
        </vt-field>
        <vt-field label="Type de client" controlId="lead-customer-type">
          <select vtSelect id="lead-customer-type" formControlName="customerType">
            @for (type of customerTypes; track type) {
              <option [value]="type">{{ customerTypeLabels[type] }}</option>
            }
          </select>
        </vt-field>
        <vt-field label="Statut" controlId="lead-status">
          <select vtSelect id="lead-status" formControlName="status">
            @for (status of statuses; track status) {
              <option [value]="status">{{ statusLabels[status] }}</option>
            }
          </select>
        </vt-field>
      </div>
      <vt-field label="Message" controlId="lead-message">
        <textarea
          vtTextarea
          id="lead-message"
          formControlName="message"
          [attr.maxlength]="limits.message"
        ></textarea>
      </vt-field>
      <div class="flex items-center justify-between gap-3 text-sm font-semibold text-ink-2">
        <span id="lead-urgent-label">Demande urgente</span>
        <vt-toggle formControlName="isUrgent" aria-labelledby="lead-urgent-label" />
      </div>

      <div class="contents" aria-live="polite">
        @if (error()) {
          <p
            class="rounded-field bg-danger-soft px-3.5 py-2.5 text-[13px] font-medium text-danger-ink"
          >
            {{ error() }}
          </p>
        }
      </div>

      <div class="flex gap-2.5">
        <button
          vtButton
          variant="secondary"
          type="button"
          class="flex-1"
          (click)="cancelled.emit()"
        >
          Annuler
        </button>
        <button vtButton type="submit" class="flex-1" [attr.aria-disabled]="pending() || null">
          {{ pending() ? 'Ajout…' : 'Ajouter le prospect' }}
        </button>
      </div>
    </form>
  `,
})
export class LeadCreate implements OnInit {
  private readonly api = inject(LeadsApi);
  private readonly site = inject(SiteContext);
  private readonly destroyRef = inject(DestroyRef);

  /** Statut de départ (colonne du kanban d'où vient le « + »). */
  readonly initialStatus = input<LeadStatus>('NEW');
  readonly created = output<LeadDetail>();
  readonly cancelled = output<void>();

  protected readonly limits = LEAD_LIMITS;
  protected readonly statuses = LEAD_STATUSES;
  protected readonly statusLabels = LEAD_STATUS_LABELS;
  protected readonly customerTypes = CUSTOMER_TYPES;
  protected readonly customerTypeLabels = CUSTOMER_TYPE_LABELS;

  protected readonly form = inject(NonNullableFormBuilder).group({
    name: ['', [Validators.required, Validators.maxLength(LEAD_LIMITS.name)]],
    subject: ['', [Validators.required, Validators.maxLength(LEAD_LIMITS.subject)]],
    phone: [''],
    email: ['', Validators.email],
    city: [''],
    postalCode: [''],
    customerType: ['INDIVIDUAL' as CustomerType],
    status: ['NEW' as LeadStatus],
    message: [''],
    isUrgent: [false],
  });
  protected readonly pending = signal(false);
  protected readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.form.controls.status.setValue(this.initialStatus());
  }

  protected invalid(name: 'name' | 'subject' | 'email'): boolean {
    const control = this.form.controls[name];
    return control.invalid && control.touched;
  }

  protected submit(): void {
    const siteId = this.site.siteId();
    if (this.pending() || !siteId) return;
    const value = this.form.getRawValue();
    if (!value.name.trim() || !value.subject.trim() || this.form.invalid) {
      this.form.markAllAsTouched();
      this.error.set(
        this.form.controls.email.invalid
          ? 'L’adresse e-mail n’est pas valide.'
          : 'Indiquez au moins le nom et la demande.',
      );
      return;
    }
    this.pending.set(true);
    this.error.set(null);
    this.api
      .create(siteId, {
        name: value.name.trim(),
        subject: value.subject.trim(),
        customerType: value.customerType,
        status: value.status,
        isUrgent: value.isUrgent,
        ...optional('phone', value.phone),
        ...optional('email', value.email),
        ...optional('city', value.city),
        ...optional('postalCode', value.postalCode),
        ...optional('message', value.message),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (lead) => {
          this.pending.set(false);
          this.created.emit(lead);
        },
        error: (error: unknown) => {
          this.pending.set(false);
          this.error.set(apiErrorMessage(error, 'Le prospect n’a pas pu être ajouté. Réessayez.'));
        },
      });
  }
}

/** Champ texte facultatif : envoyé seulement s'il est rempli. */
function optional<K extends string>(key: K, value: string): Partial<Record<K, string>> {
  const trimmed = value.trim();
  return trimmed ? ({ [key]: trimmed } as Record<K, string>) : {};
}
