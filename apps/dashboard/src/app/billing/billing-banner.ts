import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import type { BillingAlert } from '@weboria/shared-types';
import { Button, cn } from '@weboria/ui';
import { SiteContext } from '../core/site/site-context';
import { apiErrorMessage } from '../core/http-errors';
import { BillingApi, isStripeUrl } from './billing-api';

const dateFormat = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long' });

/**
 * Bandeau de facturation (coquille) : paiement refusé (mise à jour de la carte dans le portail
 * Stripe), site en pause, résiliation programmée. Annoncé une fois (`role="status"`).
 */
@Component({
  selector: 'vt-billing-banner',
  imports: [RouterLink, NgIcon, Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'status', '[class]': 'classes()' },
  template: `
    <ng-icon
      [name]="alert().kind === 'canceling' ? 'lucideClock' : 'lucideTriangleAlert'"
      size="20"
      class="mt-0.5 shrink-0"
      aria-hidden="true"
    />
    <p class="flex-1 text-sm leading-snug">
      <strong class="font-semibold">{{ title() }}</strong>
      {{ text() }}
      @if (error()) {
        <span class="mt-1 block font-medium">{{ error() }}</span>
      }
    </p>
    @if (alert().kind === 'past_due' && isOwner()) {
      <button
        vtButton
        variant="dark"
        size="sm"
        [attr.aria-disabled]="opening() || null"
        (click)="updateCard()"
      >
        Mettre à jour ma carte
      </button>
    } @else {
      <a vtButton variant="secondary" size="sm" routerLink="/abonnement">Voir mon abonnement</a>
    }
  `,
})
export class BillingBanner {
  readonly alert = input.required<BillingAlert>();

  private readonly site = inject(SiteContext);
  private readonly api = inject(BillingApi);
  private readonly document = inject(DOCUMENT);
  protected readonly opening = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly isOwner = computed(() => this.site.site()?.role === 'OWNER');

  protected readonly classes = computed(() =>
    cn(
      'flex flex-col gap-3 rounded-card border px-4 py-3.5 sm:flex-row sm:items-start',
      this.alert().kind === 'canceling'
        ? 'border-accent-border bg-accent-soft text-badge-amber-ink'
        : 'border-badge-red bg-danger-soft text-danger-ink',
    ),
  );

  protected readonly title = computed(() => {
    switch (this.alert().kind) {
      case 'past_due':
        return 'Paiement refusé.';
      case 'suspended':
        return 'Votre site est en pause.';
      default:
        return 'Résiliation programmée.';
    }
  });

  protected readonly text = computed(() => {
    const until = this.alert().until;
    const date = until ? dateFormat.format(new Date(until)) : null;
    switch (this.alert().kind) {
      case 'past_due':
        return date
          ? `Mettez à jour votre moyen de paiement avant le ${date} pour garder votre site en ligne.`
          : 'Mettez à jour votre moyen de paiement pour garder votre site en ligne.';
      case 'suspended':
        return 'Ses visiteurs voient une page d’indisponibilité. Réglez ou reprenez votre abonnement pour le remettre en ligne.';
      default:
        return date
          ? `Votre abonnement prend fin le ${date} : votre site sera ensuite mis en pause.`
          : 'Votre abonnement prend fin à la fin de la période payée.';
    }
  });

  protected async updateCard(): Promise<void> {
    const siteId = this.site.siteId();
    if (!siteId || this.opening()) return;
    this.opening.set(true);
    this.error.set(null);
    try {
      const { url } = await this.api.portal(siteId, { flow: 'payment_method' });
      if (!isStripeUrl(url)) throw new Error('URL inattendue');
      this.document.location.assign(url);
    } catch (error) {
      this.error.set(apiErrorMessage(error, 'Le portail de paiement est indisponible. Réessayez.'));
      this.opening.set(false);
    }
  }
}
