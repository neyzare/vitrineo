import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Button, Field, TextInput } from '@vitrio/ui';
import { AuthStore } from '../core/auth/auth-store';
import { safeRedirect } from '../core/auth/redirect';
import { apiErrorMessage } from '../core/http-errors';
import { AuthLayout } from './auth-layout';
import { GoogleButton } from './google-button';

/** Écran Connexion (maquette Connexion). */
@Component({
  selector: 'vt-login',
  imports: [ReactiveFormsModule, RouterLink, AuthLayout, GoogleButton, Button, Field, TextInput],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <vt-auth-layout
      heading="Content de vous revoir"
      subheading="Connectez-vous pour voir vos demandes et vos statistiques."
    >
      <vt-google-button [redirect]="redirect()" />

      <form class="flex flex-col gap-[22px]" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <vt-field label="Adresse e-mail" controlId="login-email">
          <input
            vtInput
            id="login-email"
            type="email"
            autocomplete="email"
            formControlName="email"
          />
        </vt-field>

        <div class="flex flex-col">
          <div class="mb-1.5 flex items-center justify-between">
            <label class="block text-[13px] font-semibold text-ink-2" for="login-password"
              >Mot de passe</label
            >
            <a
              routerLink="/mot-de-passe-oublie"
              class="-my-2 py-2 text-[13px] font-semibold text-primary hover:text-primary-dark"
            >
              Mot de passe oublié ?
            </a>
          </div>
          <input
            vtInput
            id="login-password"
            type="password"
            autocomplete="current-password"
            formControlName="password"
          />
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

        <button vtButton type="submit" class="h-12" [attr.aria-disabled]="pending() || null">
          {{ pending() ? 'Connexion…' : 'Se connecter' }}
        </button>
      </form>

      <p class="text-sm text-muted">
        Pas encore de site ?
        <a
          routerLink="/creer-mon-site"
          [queryParams]="redirect() ? { redirect: redirect() } : {}"
          class="inline-block py-2 font-semibold text-primary hover:text-primary-dark"
          >Créer mon site</a
        >
      </p>
    </vt-auth-layout>
  `,
})
export class Login {
  /** Page demandée avant la connexion (`?redirect=`), limitée aux chemins internes. */
  readonly redirect = input<string>();
  /** `?erreur=google` : retour en échec de « Continuer avec Google ». */
  readonly erreur = input<string>();

  private readonly store = inject(AuthStore);
  private readonly router = inject(Router);

  protected readonly form = inject(NonNullableFormBuilder).group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });
  protected readonly pending = signal(false);
  private readonly submitError = signal<string | null>(null);
  /** Erreur de soumission, sinon retour en échec de Google. */
  protected readonly error = computed(
    () =>
      this.submitError() ??
      (this.erreur() === 'google'
        ? 'La connexion avec Google n’a pas abouti. Réessayez ou utilisez votre e-mail.'
        : null),
  );

  protected async submit(): Promise<void> {
    // Bouton laissé actif pendant l'envoi (il garde le focus clavier) : on ignore le double envoi.
    if (this.pending()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.submitError.set('Saisissez votre adresse e-mail et votre mot de passe.');
      return;
    }
    this.pending.set(true);
    this.submitError.set(null);
    try {
      await this.store.login(this.form.getRawValue());
      await this.router.navigateByUrl(safeRedirect(this.redirect()));
    } catch (error) {
      this.submitError.set(apiErrorMessage(error, 'Connexion impossible. Réessayez.'));
    } finally {
      this.pending.set(false);
    }
  }
}
