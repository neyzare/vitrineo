import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Button, Field, TextInput } from '@weboria/ui';
import { firstValueFrom } from 'rxjs';
import { AuthApi } from '../core/auth/auth-api';
import { apiErrorMessage } from '../core/http-errors';
import { AuthLayout } from './auth-layout';

/**
 * Demande de lien de réinitialisation. Le message de confirmation est le même que le compte
 * existe ou non (l'API ne le révèle pas non plus).
 */
@Component({
  selector: 'vt-forgot-password',
  imports: [ReactiveFormsModule, RouterLink, AuthLayout, Button, Field, TextInput],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <vt-auth-layout
      heading="Mot de passe oublié"
      subheading="Indiquez votre adresse e-mail, nous vous envoyons un lien pour en choisir un nouveau."
    >
      @if (sent()) {
        <div
          class="flex flex-col gap-2 rounded-card border border-line bg-primary-soft p-5"
          role="status"
        >
          <p class="text-sm font-semibold text-primary-dark">Vérifiez votre boîte de réception</p>
          <p class="text-sm text-ink-2">
            Si un compte existe pour {{ form.controls.email.value }}, vous allez recevoir un lien
            valable 1 heure.
          </p>
        </div>
      } @else {
        <form class="flex flex-col gap-[22px]" [formGroup]="form" (ngSubmit)="submit()" novalidate>
          <vt-field label="Adresse e-mail" controlId="forgot-email">
            <input
              vtInput
              id="forgot-email"
              type="email"
              autocomplete="email"
              formControlName="email"
            />
          </vt-field>
          <div class="contents" aria-live="polite">
            @if (error()) {
              <p
                class="rounded-field bg-danger-soft px-3.5 py-2.5 text-[13px] font-medium text-danger-ink"
              >
                {{ error() }}
              </p>
            }
          </div>
          <button vtButton type="submit" class="h-12" [attr.aria-disabled]="pending() || null">
            {{ pending() ? 'Envoi…' : 'Recevoir le lien' }}
          </button>
        </form>
      }
      <a
        routerLink="/connexion"
        class="inline-block py-2 text-sm font-semibold text-primary hover:text-primary-dark"
        >Retour à la connexion</a
      >
    </vt-auth-layout>
  `,
})
export class ForgotPassword {
  private readonly api = inject(AuthApi);

  protected readonly form = inject(NonNullableFormBuilder).group({
    email: ['', [Validators.required, Validators.email]],
  });
  protected readonly pending = signal(false);
  protected readonly sent = signal(false);
  protected readonly error = signal<string | null>(null);

  protected async submit(): Promise<void> {
    // Bouton laissé actif pendant l'envoi (il garde le focus clavier) : on ignore le double envoi.
    if (this.pending()) return;
    if (this.form.invalid) {
      this.error.set('Saisissez une adresse e-mail valide.');
      return;
    }
    this.pending.set(true);
    this.error.set(null);
    try {
      await firstValueFrom(this.api.forgotPassword(this.form.getRawValue()));
      this.sent.set(true);
    } catch (error) {
      this.error.set(apiErrorMessage(error));
    } finally {
      this.pending.set(false);
    }
  }
}
