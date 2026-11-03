import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  type OnInit,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Button } from '@weboria/ui';
import { firstValueFrom } from 'rxjs';
import { AuthApi } from '../core/auth/auth-api';
import { AuthStore } from '../core/auth/auth-store';
import { apiErrorMessage } from '../core/http-errors';
import { AuthLayout } from './auth-layout';

/** Confirmation de l'adresse e-mail depuis le lien reçu après l'inscription (`?jeton=`). */
@Component({
  selector: 'vt-verify-email',
  imports: [RouterLink, AuthLayout, Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <vt-auth-layout
      heading="Confirmation de votre adresse"
      subheading="Elle nous permet de vous transmettre les demandes de vos clients."
    >
      <div aria-live="polite" class="contents">
        @if (state() === 'pending') {
          <p class="text-sm text-ink-2" role="status">Confirmation en cours…</p>
        } @else if (state() === 'done') {
          <div class="flex flex-col gap-2 rounded-card border border-line bg-primary-soft p-5">
            <p class="text-sm font-semibold text-primary-dark">Adresse confirmée</p>
            <p class="text-sm text-ink-2">
              Vous recevrez désormais vos demandes, vos rendez-vous et vos rapports par e-mail.
            </p>
          </div>
          <a vtButton routerLink="/" class="h-12">Accéder à mon espace</a>
        } @else {
          <p
            class="rounded-field bg-danger-soft px-3.5 py-2.5 text-[13px] font-medium text-danger-ink"
            role="alert"
          >
            {{ error() }}
          </p>
          <a vtButton variant="secondary" routerLink="/" class="h-12">Accéder à mon espace</a>
        }
      </div>
    </vt-auth-layout>
  `,
})
export class VerifyEmail implements OnInit {
  private readonly api = inject(AuthApi);
  private readonly store = inject(AuthStore);
  /** Jeton du lien (paramètre `jeton`, lié par le routeur). */
  readonly jeton = input<string>();
  protected readonly state = signal<'pending' | 'done' | 'failed'>('pending');
  protected readonly error = signal('');

  async ngOnInit(): Promise<void> {
    const token = this.jeton();
    if (!token) {
      this.fail('Ce lien est incomplet. Demandez un nouvel e-mail depuis votre espace.');
      return;
    }
    try {
      await firstValueFrom(this.api.verifyEmail({ token }));
      this.state.set('done');
      // Bandeau de l'espace retiré si l'utilisateur est connecté sur cet appareil.
      await this.store.refresh().catch(() => undefined);
    } catch (error) {
      this.fail(apiErrorMessage(error, 'La confirmation a échoué. Réessayez.'));
    }
  }

  private fail(message: string): void {
    this.error.set(message);
    this.state.set('failed');
  }
}
