import { ChangeDetectionStrategy, Component, inject, input, OnInit, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '@weboria/shared-types';
import { Button, Field, TextInput } from '@weboria/ui';
import { AuthStore } from '../core/auth/auth-store';
import { apiErrorMessage } from '../core/http-errors';
import { AuthLayout } from './auth-layout';

/**
 * Création du compte, puis confirmation de l'adresse par e-mail et connexion, qui mène à
 * l'onboarding (ou à `?redirect=`, lien d'invitation). L'écran « vérifiez vos e-mails » est le
 * même si l'adresse a déjà un compte.
 */
@Component({
  selector: 'vt-signup',
  imports: [ReactiveFormsModule, RouterLink, AuthLayout, Button, Field, TextInput],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <vt-auth-layout
      [heading]="sentTo() ? 'Vérifiez vos e-mails' : 'Créez votre compte'"
      [subheading]="
        sentTo()
          ? 'Plus qu’une étape avant de préparer votre site.'
          : 'Quelques secondes, puis nous préparons votre site avec vous.'
      "
    >
      @if (sentTo(); as address) {
        <div
          class="flex flex-col gap-2 rounded-card border border-line bg-primary-soft p-5"
          role="status"
        >
          <p class="text-sm font-semibold text-primary-dark">E-mail envoyé à {{ address }}</p>
          <p class="text-sm text-ink-2">
            Ouvrez le lien qu’il contient pour confirmer votre adresse, puis connectez-vous. Rien
            reçu après quelques minutes ? Regardez dans les indésirables.
          </p>
        </div>
        <a
          vtButton
          routerLink="/connexion"
          [queryParams]="redirect() ? { redirect: redirect() } : {}"
          class="h-12"
          >J’ai confirmé, me connecter</a
        >
      } @else {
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
      }
    </vt-auth-layout>
  `,
})
export class Signup implements OnInit {
  private readonly store = inject(AuthStore);

  /** Page à rejoindre après la connexion (`?redirect=`), vérifiée par l'écran de connexion. */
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
  /** Adresse à confirmer, une fois la demande envoyée. */
  protected readonly sentTo = signal<string | null>(null);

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
      this.sentTo.set(this.form.getRawValue().email.trim());
    } catch (error) {
      this.error.set(apiErrorMessage(error, 'Création du compte impossible. Réessayez.'));
    } finally {
      this.pending.set(false);
    }
  }
}
