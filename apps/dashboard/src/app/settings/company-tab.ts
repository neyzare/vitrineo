import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import { LEAD_PHONE } from '@weboria/shared-types';
import { Button, Card, Field, TextInput } from '@weboria/ui';
import { AuthStore } from '../core/auth/auth-store';
import { apiErrorMessage } from '../core/http-errors';
import { SettingsApi } from './settings-api';

/**
 * Onglet Entreprise : profil du compte connecté (nom, téléphone des SMS urgents). Les
 * informations affichées sur le site (raison sociale, adresse, horaires, SIRET) se
 * modifient dans « Mon site », où elles sont publiées avec le reste du contenu.
 */
@Component({
  selector: 'vt-company-tab',
  imports: [ReactiveFormsModule, RouterLink, NgIcon, Button, Card, Field, TextInput],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-[22px]' },
  template: `
    <vt-card title="Votre compte" subtitle="Les informations de la personne connectée.">
      <form class="flex flex-col gap-4" [formGroup]="form" (ngSubmit)="save()" novalidate>
        <div class="grid gap-4 sm:grid-cols-2">
          <vt-field label="Prénom" controlId="profile-first-name">
            <input
              vtInput
              id="profile-first-name"
              autocomplete="given-name"
              formControlName="firstName"
            />
          </vt-field>
          <vt-field label="Nom" controlId="profile-last-name">
            <input
              vtInput
              id="profile-last-name"
              autocomplete="family-name"
              formControlName="lastName"
            />
          </vt-field>
          <vt-field
            label="Adresse e-mail"
            controlId="profile-email"
            hint="Celle de votre connexion. Écrivez-nous pour la changer."
            #email="vtField"
          >
            <input
              vtInput
              id="profile-email"
              type="email"
              readonly
              class="bg-background text-muted"
              [value]="store.user()?.email ?? ''"
              [attr.aria-describedby]="email.describedBy()"
            />
          </vt-field>
          <vt-field
            label="Téléphone mobile"
            controlId="profile-phone"
            hint="Reçoit les SMS des demandes urgentes."
            [error]="phoneError() ?? undefined"
            #phone="vtField"
          >
            <input
              vtInput
              id="profile-phone"
              type="tel"
              autocomplete="tel"
              formControlName="phone"
              [attr.aria-describedby]="phone.describedBy()"
              [attr.aria-invalid]="phoneError() ? true : null"
            />
          </vt-field>
        </div>
        <div class="flex flex-wrap items-center gap-3" aria-live="polite">
          <button vtButton type="submit" [attr.aria-disabled]="pending() || null">
            Enregistrer
          </button>
          @if (saved()) {
            <span class="text-sm text-primary-dark">Profil enregistré.</span>
          }
          @if (error()) {
            <span class="text-sm text-danger-ink">{{ error() }}</span>
          }
        </div>
      </form>
    </vt-card>

    <vt-card
      title="Votre entreprise"
      subtitle="Nom affiché, adresse, horaires, mentions légales : ces informations apparaissent sur votre site."
    >
      <div>
        <a vtButton variant="secondary" size="sm" routerLink="/mon-site">
          <ng-icon name="lucidePencil" size="15" />
          Modifier dans Mon site
        </a>
      </div>
    </vt-card>
  `,
})
export class CompanyTab {
  protected readonly store = inject(AuthStore);
  private readonly api = inject(SettingsApi);

  protected readonly pending = signal(false);
  protected readonly saved = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly phoneError = signal<string | null>(null);

  protected readonly form = inject(NonNullableFormBuilder).group({
    firstName: [
      this.store.user()?.firstName ?? '',
      [Validators.required, Validators.maxLength(80)],
    ],
    lastName: [this.store.user()?.lastName ?? '', [Validators.required, Validators.maxLength(80)]],
    phone: [this.store.user()?.phone ?? '', Validators.pattern(LEAD_PHONE)],
  });

  protected async save(): Promise<void> {
    if (this.pending()) return;
    this.saved.set(false);
    this.error.set(null);
    this.phoneError.set(this.form.controls.phone.invalid ? 'Numéro de téléphone invalide.' : null);
    if (this.form.invalid) {
      if (!this.phoneError()) this.error.set('Renseignez votre prénom et votre nom.');
      return;
    }
    this.pending.set(true);
    try {
      const { firstName, lastName, phone } = this.form.getRawValue();
      await this.api.updateProfile({ firstName, lastName, phone: phone.trim() || null });
      await this.store.refresh();
      this.saved.set(true);
    } catch (error) {
      this.error.set(apiErrorMessage(error, 'Enregistrement impossible. Réessayez.'));
    } finally {
      this.pending.set(false);
    }
  }
}
