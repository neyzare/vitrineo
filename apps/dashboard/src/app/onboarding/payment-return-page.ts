import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import { Button } from '@weboria/ui';
import { AuthStore } from '../core/auth/auth-store';
import { OnboardingStore } from './onboarding-store';

/** Intervalle et durée d'attente de la mise en ligne après le paiement. */
const POLL_INTERVAL_MS = 2_000;
const MAX_WAIT_MS = 90_000;

/**
 * Retour de Stripe Checkout (`/inscription/paiement?session_id=…`) : le paiement est confirmé
 * par webhook, puis le serveur met le site en ligne. La page attend cet état sans rien
 * affirmer avant, puis ouvre l'écran Succès.
 * Si l'artisan ferme l'onglet, la mise en ligne se fait quand même.
 */
@Component({
  selector: 'vt-payment-return-page',
  imports: [RouterLink, NgIcon, Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class:
      'flex min-h-dvh flex-col items-center justify-center gap-6 bg-background px-5 py-10 text-center',
  },
  template: `
    <span
      class="flex size-16 items-center justify-center rounded-full bg-primary-soft text-primary"
      aria-hidden="true"
    >
      <ng-icon
        [name]="late() ? 'lucideClock' : 'lucideLoaderCircle'"
        size="30"
        [class.animate-spin]="!late()"
      />
    </span>
    <div class="flex max-w-[520px] flex-col gap-2" aria-live="polite">
      <h1 class="font-display text-[28px] font-bold tracking-tight">
        {{ late() ? 'Paiement pas encore confirmé' : 'Nous vérifions votre paiement…' }}
      </h1>
      <p class="text-base text-muted">
        @if (late()) {
          Si votre paiement a abouti, votre site sera mis en ligne automatiquement dans quelques
          minutes. Sinon, vous pouvez reprendre le paiement.
        } @else {
          Dès qu’il est confirmé, votre site est mis en ligne. Cela prend quelques secondes.
        }
      </p>
    </div>
    @if (late()) {
      <div class="flex flex-wrap justify-center gap-2">
        <a vtButton routerLink="/inscription/formule">Reprendre le paiement</a>
        <a vtButton variant="secondary" routerLink="/">Aller à mon tableau de bord</a>
      </div>
    }
  `,
})
export class PaymentReturnPage {
  private readonly store = inject(OnboardingStore);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthStore);
  private readonly siteId: string | null;
  protected readonly late = signal(false);
  private readonly started = Date.now();
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      if (this.timer) clearTimeout(this.timer);
    });
    const query = inject(ActivatedRoute).snapshot.queryParamMap;
    this.siteId = query.get('site');
    // Arrivée sans retour de Stripe (lien copié, favori) : rien à attendre ici.
    if (!query.get('session_id') || !this.siteId) {
      void this.router.navigate([this.auth.sites().length ? '/' : '/inscription']);
      return;
    }
    void this.poll();
  }

  private async poll(): Promise<void> {
    try {
      const state = await this.store.refresh(this.siteId ?? undefined);
      if (state?.status === 'ACTIVE') {
        await this.router.navigate(['/inscription', 'succes']);
        return;
      }
    } catch {
      // Coupure passagère : nouvel essai au prochain intervalle.
    }
    if (Date.now() - this.started > MAX_WAIT_MS) {
      this.late.set(true);
      return;
    }
    this.timer = setTimeout(() => void this.poll(), POLL_INTERVAL_MS);
  }
}
