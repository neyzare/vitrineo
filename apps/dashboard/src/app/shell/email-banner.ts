import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { Button } from '@weboria/ui';
import { firstValueFrom } from 'rxjs';
import { AuthApi } from '../core/auth/auth-api';

/**
 * Adresse e-mail pas encore confirmée : les notifications qui contiennent des données de
 * prospects ne partent pas. Le bandeau le dit et propose de renvoyer le lien.
 */
@Component({
  selector: 'vt-email-banner',
  imports: [Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="flex flex-wrap items-center gap-3 border-b border-accent-border bg-accent-soft px-5 py-3 text-sm text-ink lg:px-8"
      role="status"
    >
      <p class="flex-1">
        <strong class="font-semibold">Confirmez votre adresse e-mail</strong> ({{ email() }}) pour
        recevoir les demandes de vos clients. Le lien vous a été envoyé à l’inscription.
      </p>
      @if (sent()) {
        <span class="font-semibold">E-mail renvoyé.</span>
      } @else {
        <button vtButton variant="secondary" size="sm" [disabled]="sending()" (click)="resend()">
          Renvoyer l’e-mail
        </button>
      }
    </div>
  `,
})
export class EmailBanner {
  private readonly api = inject(AuthApi);
  readonly email = input.required<string>();
  protected readonly sending = signal(false);
  protected readonly sent = signal(false);

  protected async resend(): Promise<void> {
    this.sending.set(true);
    try {
      await firstValueFrom(this.api.resendEmailVerification());
      this.sent.set(true);
    } finally {
      this.sending.set(false);
    }
  }
}
