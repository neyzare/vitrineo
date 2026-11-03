import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  linkedSignal,
  type OnInit,
  signal,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '@weboria/shared-types';
import { Button, Field, TextInput } from '@weboria/ui';
import { firstValueFrom } from 'rxjs';
import { AuthApi } from '../core/auth/auth-api';
import { AuthStore } from '../core/auth/auth-store';
import { apiErrorMessage } from '../core/http-errors';
import { AuthLayout } from './auth-layout';

/** Choix d'un nouveau mot de passe depuis le lien de l'e-mail (`?token=`). */
@Component({
  selector: 'vt-reset-password',
  imports: [ReactiveFormsModule, RouterLink, AuthLayout, Button, Field, TextInput],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <vt-auth-layout
      heading="Nouveau mot de passe"
      subheading="Choisissez un mot de passe que vous n’utilisez nulle part ailleurs."
    >
      @if (done()) {
        <div
          class="flex flex-col gap-2 rounded-card border border-line bg-primary-soft p-5"
          role="status"
        >
          <p class="text-sm font-semibold text-primary-dark">Mot de passe modifié</p>
          <p class="text-sm text-ink-2">
            Par sécurité, vous avez été déconnecté de tous vos appareils.
          </p>
        </div>
        <a vtButton routerLink="/connexion" class="h-12">Se connecter</a>
      } @else if (!resetToken()) {
        <p
          class="rounded-field bg-danger-soft px-3.5 py-2.5 text-[13px] font-medium text-danger-ink"
          role="alert"
        >
          Ce lien est incomplet. Faites une nouvelle demande.
        </p>
        <a
          routerLink="/mot-de-passe-oublie"
          class="inline-block py-2 text-sm font-semibold text-primary hover:text-primary-dark"
          >Recevoir un nouveau lien</a
        >
      } @else {
        <form class="flex flex-col gap-[22px]" [formGroup]="form" (ngSubmit)="submit()" novalidate>
          <vt-field
            label="Nouveau mot de passe"
            controlId="reset-password"
            [hint]="passwordHint"
            #password="vtField"
          >
            <input
              vtInput
              id="reset-password"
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
            {{ pending() ? 'Enregistrement…' : 'Enregistrer' }}
          </button>
        </form>
      }
    </vt-auth-layout>
  `,
})
export class ResetPassword implements OnInit {
  /** Jeton du lien de l'e-mail (`?token=`), gardé en mémoire puis retiré de l'URL. */
  readonly token = input<string>();
  protected readonly resetToken = linkedSignal<string | undefined, string | undefined>({
    source: this.token,
    // Garde le jeton quand il disparaît de l'URL (voir ngOnInit).
    computation: (value, previous) => value ?? previous?.value,
  });

  private readonly api = inject(AuthApi);
  private readonly store = inject(AuthStore);
  private readonly router = inject(Router);

  ngOnInit(): void {
    // Le jeton ne reste ni dans l'historique ni dans la barre d'adresse.
    if (this.resetToken()) {
      void this.router.navigate([], { queryParams: {}, replaceUrl: true });
    }
  }

  protected readonly passwordHint = `Au moins ${PASSWORD_MIN_LENGTH} caractères.`;
  protected readonly form = inject(NonNullableFormBuilder).group({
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
  protected readonly done = signal(false);
  protected readonly error = signal<string | null>(null);

  protected async submit(): Promise<void> {
    // Bouton laissé actif pendant l'envoi (il garde le focus clavier) : on ignore le double envoi.
    if (this.pending()) return;
    const token = this.resetToken();
    if (!token || this.form.invalid) {
      this.error.set(`Le mot de passe doit contenir au moins ${PASSWORD_MIN_LENGTH} caractères.`);
      return;
    }
    this.pending.set(true);
    this.error.set(null);
    try {
      await firstValueFrom(
        this.api.resetPassword({ token, password: this.form.getRawValue().password }),
      );
      // Toutes les sessions ont été révoquées côté serveur.
      this.store.clear();
      this.done.set(true);
    } catch (error) {
      this.error.set(apiErrorMessage(error));
    } finally {
      this.pending.set(false);
    }
  }
}
