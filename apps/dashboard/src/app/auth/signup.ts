import { ChangeDetectionStrategy, Component, inject, input, OnInit, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '@vitrio/shared-types';
import { Button, Field, TextInput } from '@vitrio/ui';
import { AuthStore } from '../core/auth/auth-store';
import { safeRedirect } from '../core/auth/redirect';
import { apiErrorMessage } from '../core/http-errors';
import { AuthLayout } from './auth-layout';
import { GoogleButton } from './google-button';

/**
 * Création du compte ; la création du site se fait ensuite dans l'onboarding. Avec
 * `?redirect=` (lien d'invitation), on y retourne au lieu de lancer l'onboarding.
 */
@Component({
  selector: 'vt-signup',
  imports: [ReactiveFormsModule, RouterLink, AuthLayout, GoogleButton, Button, Field, TextInput],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <vt-auth-layout
      heading="Créez votre compte"
      subheading="Quelques secondes, puis nous préparons votre site avec vous."
    >
      <vt-google-button [redirect]="redirect()" />

      <form class="flex flex-col gap-[18px]" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <div class="grid gap-[18px] sm:grid-cols-2">
          <vt-field label="Prénom" controlId="signup-first-name">
            <input
              vtInput
              id="signup-first-name"
              autocomplete="given-name"
              formControlName="firstName"
            />
          </vt-field>
          <vt-field label="Nom" controlId="signup-last-name">
            <input
              vtInput
              id="signup-last-name"
              autocomplete="family-name"
              formControlName="lastName"
            />
          </vt-field>
        </div>
        <vt-field label="Adresse e-mail" controlId="signup-email">
          <input
            vtInput
            id="signup-email"
            type="email"
            autocomplete="email"
            formControlName="email"
          />
        </vt-field>
        <vt-field
          label="Mot de passe"
          controlId="signup-password"
          [hint]="passwordHint"
          #password="vtField"
        >
          <input
            vtInput
            id="signup-password"
            type="password"
            autocomplete="new-password"
            formControlName="password"
            [attr.aria-describedby]="password.describedBy()"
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
          {{ pending() ? 'Création…' : 'Créer mon compte' }}
        </button>
      </form>
      <p class="text-sm text-muted">
        Déjà un compte ?
        <a
          routerLink="/connexion"
          [queryParams]="redirect() ? { redirect: redirect() } : {}"
          class="inline-block py-2 font-semibold text-primary hover:text-primary-dark"
          >Se connecter</a
        >
      </p>
    </vt-auth-layout>
  `,
})
export class Signup implements OnInit {
  private readonly store = inject(AuthStore);
  private readonly router = inject(Router);

  /** Page à rejoindre après la création du compte (`?redirect=`), chemins internes seulement. */
  readonly redirect = input<string>();
  /** Adresse proposée (`?email=`, lien d'invitation). */
  readonly email = input<string>();

  protected readonly passwordHint = `Au moins ${PASSWORD_MIN_LENGTH} caractères.`;
  protected readonly form = inject(NonNullableFormBuilder).group({
    firstName: ['', Validators.required],
    lastName: ['', Validators.required],
    email: ['', [Validators.required, Validators.email]],
    password: [
      '',
      [
        Validators.required,
        Validators.minLength(PASSWORD_MIN_LENGTH),
        Validators.maxLength(PASSWORD_MAX_LENGTH),
      ],
    ],
  });
  protected readonly pending = signal(false);
  protected readonly error = signal<string | null>(null);

  ngOnInit(): void {
    const email = this.email();
    if (email) this.form.controls.email.setValue(email);
  }

  protected async submit(): Promise<void> {
    // Bouton laissé actif pendant l'envoi (il garde le focus clavier) : on ignore le double envoi.
    if (this.pending()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.error.set(
        this.form.controls.password.invalid
          ? `Le mot de passe doit contenir au moins ${PASSWORD_MIN_LENGTH} caractères.`
          : 'Renseignez tous les champs avec une adresse e-mail valide.',
      );
      return;
    }
    this.pending.set(true);
    this.error.set(null);
    try {
      await this.store.signup(this.form.getRawValue());
      const redirect = this.redirect();
      await this.router.navigateByUrl(redirect ? safeRedirect(redirect) : '/inscription/metier');
    } catch (error) {
      this.error.set(apiErrorMessage(error, 'Création du compte impossible. Réessayez.'));
    } finally {
      this.pending.set(false);
    }
  }
}
