import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Button, Field, TextInput } from '@weboria/ui';
import { catchError, map, of } from 'rxjs';
import { AuthApi } from '../core/auth/auth-api';
import { AuthStore } from '../core/auth/auth-store';
import { safeRedirect } from '../core/auth/redirect';
import { apiErrorMessage } from '../core/http-errors';
import { AuthLayout } from './auth-layout';

/** Écran Connexion (maquette Connexion). */
@Component({
  selector: 'vt-login',
  imports: [ReactiveFormsModule, RouterLink, AuthLayout, Button, Field, TextInput],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <vt-auth-layout
      heading="Content de vous revoir"
      subheading="Connectez-vous pour voir vos demandes et vos statistiques."
    >
      @if (googleEnabled()) {
        <a vtButton variant="secondary" class="h-12" href="/api/auth/google">
          <!-- Logo « G » de Google : couleurs imposées par la charte de connexion Google. -->
          <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
            <path
              fill="#FFC107"
              d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"
            />
            <path
              fill="#FF3D00"
              d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
            />
            <path
              fill="#4CAF50"
              d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"
            />
            <path
              fill="#1976D2"
              d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"
            />
          </svg>
          Continuer avec Google
        </a>
        <div class="flex items-center gap-3 text-[13px] text-faint" aria-hidden="true">
          <span class="h-px flex-1 bg-line"></span>ou avec votre e-mail<span
            class="h-px flex-1 bg-line"
          ></span>
        </div>
      }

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
  protected readonly googleEnabled = toSignal(
    inject(AuthApi)
      .config()
      .pipe(
        map((config) => config.googleEnabled),
        catchError(() => of(false)),
      ),
    { initialValue: false },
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
