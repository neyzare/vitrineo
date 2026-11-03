import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import {
  type BillingInterval,
  type BillingResponse,
  type InvoiceStatus,
  PLAN_DETAILS,
  PLAN_FEATURES,
  PLAN_IDS,
  PLAN_PRICE_CENTS,
  type PlanFeature,
  type PlanId,
  planFor,
  type PortalRequest,
  type SubscriptionStatus,
} from '@weboria/shared-types';
import { Badge, Button, Card, cn, PageHeader, SegmentedControl, type Tone } from '@weboria/ui';
import { map } from 'rxjs';
import { SiteContext } from '../core/site/site-context';
import { formatEuros } from '../core/format';
import { apiErrorMessage } from '../core/http-errors';
import { BillingApi, isStripeUrl } from './billing-api';

const FEATURE_LABELS: Readonly<Record<PlanFeature, string>> = {
  leads: 'Le suivi des prospects',
  advice: 'Les conseils IA',
  searchConsole: 'Search Console',
  smsAlerts: 'Les alertes SMS',
  cityPages: 'Les pages par ville',
  appointments: 'La prise de rendez-vous',
  multiPage: 'Le site sur plusieurs pages',
  advancedEditor: 'L’éditeur avancé',
  proModels: 'Les modèles Pro',
  premiumModels: 'Les modèles Premium',
};

const INVOICE_BADGES: Readonly<Record<InvoiceStatus, { label: string; tone: Tone }>> = {
  PAID: { label: 'Payée', tone: 'green' },
  OPEN: { label: 'À payer', tone: 'amber' },
  UNCOLLECTIBLE: { label: 'Impayée', tone: 'red' },
  DRAFT: { label: 'Brouillon', tone: 'neutral' },
  VOID: { label: 'Annulée', tone: 'neutral' },
};

/** Abonnements remplacés par une nouvelle souscription (Checkout), pas modifiés au portail. */
const REPLACEABLE: readonly SubscriptionStatus[] = ['CANCELED', 'INCOMPLETE_EXPIRED', 'UNPAID'];

/**
 * Date à la française, « 1er » compris (« 1er octobre », « 1er sept. 2026 ») ; l'année seulement
 * si demandée ou si elle diffère de l'année en cours.
 */
export function frenchDate(
  value: Date,
  month: 'long' | 'short',
  year: 'always' | 'if-other' = 'always',
  now = new Date(),
): string {
  const withYear = year === 'always' || value.getFullYear() !== now.getFullYear();
  const monthName = new Intl.DateTimeFormat('fr-FR', { month }).format(value);
  const day = value.getDate();
  return `${day === 1 ? '1er' : day} ${monthName}${withYear ? ` ${value.getFullYear()}` : ''}`;
}

/**
 * Écran Abonnement (maquette AppAbonnement) : formules (changement dans le portail Stripe, ou
 * souscription par Checkout), domaine, moyen de paiement, factures, résiliation. Toute
 * écriture passe par Stripe ; l'état affiché vient de la base (webhooks).
 */
@Component({
  selector: 'vt-billing-page',
  imports: [NgIcon, RouterLink, Badge, Button, Card, PageHeader, SegmentedControl],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-[22px]' },
  template: `
    <vt-page-header
      title="Abonnement"
      subtitle="Gérez votre formule, votre nom de domaine et vos factures."
    >
      <vt-segmented-control
        aria-label="Période de facturation"
        [options]="intervals"
        [(value)]="interval"
      />
    </vt-page-header>

    <div aria-live="polite" class="contents">
      @if (featureNotice(); as notice) {
        <p
          class="rounded-card border border-primary-border bg-primary-soft px-4 py-3 text-sm text-primary-dark"
        >
          {{ notice }}
        </p>
      }
      @if (returnNotice()) {
        <p class="rounded-card border border-line bg-surface px-4 py-3 text-sm text-ink-2">
          Merci : votre abonnement est mis à jour. Les changements peuvent prendre quelques secondes
          à s’afficher.
        </p>
      }
      @if (error()) {
        <p
          #errorBox
          tabindex="-1"
          class="scroll-mt-6 rounded-field bg-danger-soft px-3.5 py-2.5 text-[13px] font-medium text-danger-ink focus:outline-none"
        >
          {{ error() }}
        </p>
      }
    </div>

    @if (billing(); as data) {
      <div class="grid gap-4 lg:grid-cols-3">
        @for (plan of plans; track plan) {
          <section [class]="planClass(plan)" [attr.aria-labelledby]="'plan-' + plan">
            <div class="flex items-center justify-between gap-3">
              <h2 [id]="'plan-' + plan" class="font-display text-xl font-bold tracking-tight">
                {{ details[plan].label }}
              </h2>
              @if (isCurrentPlan(plan)) {
                <vt-badge tone="green">Actuelle</vt-badge>
              } @else if (plan === 'premium') {
                <vt-badge tone="amber">Le plus complet</vt-badge>
              }
            </div>
            <p class="text-sm leading-normal text-muted">{{ details[plan].tagline }}</p>
            <p class="flex items-end gap-1.5">
              <span class="font-display text-[42px] leading-none font-extrabold">{{
                price(plan)
              }}</span>
              <span class="pb-[5px] text-[13px] text-muted">{{ priceUnit() }}</span>
            </p>
            @if (isCurrent(plan)) {
              <span
                class="inline-flex h-[42px] items-center justify-center rounded-field border border-field-border bg-surface px-4 text-sm font-semibold text-primary-dark"
                >Votre formule actuelle</span
              >
            } @else {
              <button
                vtButton
                [variant]="plan === 'premium' ? 'dark' : 'secondary'"
                [attr.aria-disabled]="!canChoose() || pending() || null"
                (click)="choose(plan)"
              >
                {{ actionLabel(plan) }}
              </button>
            }
            <ul class="flex flex-col gap-[11px] border-t border-line-soft pt-[18px]">
              @for (item of details[plan].includes; track item) {
                <li class="flex items-start gap-2.5 text-sm leading-snug text-ink-2">
                  <span
                    class="mt-px flex size-[18px] shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary"
                    aria-hidden="true"
                  >
                    <ng-icon name="lucideCheck" size="11" />
                  </span>
                  {{ item }}
                </li>
              }
              @for (item of details[plan].excludes; track item) {
                <li class="flex items-start gap-2.5 text-sm leading-snug text-faint">
                  <span
                    class="mt-px flex size-[18px] shrink-0 items-center justify-center rounded-full bg-line-soft"
                    aria-hidden="true"
                  >
                    <ng-icon name="lucideX" size="11" />
                  </span>
                  <span><span class="sr-only">Non inclus : </span>{{ item }}</span>
                </li>
              }
            </ul>
          </section>
        }
      </div>

      <div class="grid gap-4 lg:grid-cols-3">
        <vt-card>
          <div class="flex items-center justify-between gap-3">
            <h2 class="text-base font-semibold">Nom de domaine</h2>
            @if (data.domain; as domain) {
              <vt-badge [tone]="domain.status === 'ACTIVE' ? 'green' : 'amber'">
                {{
                  domain.status === 'ACTIVE'
                    ? 'Actif'
                    : domain.status === 'REGISTERING'
                      ? 'Commande en cours'
                      : 'En attente'
                }}
              </vt-badge>
            }
          </div>
          @if (data.domain; as domain) {
            <p class="font-display text-[22px] font-bold break-all">{{ domain.hostname }}</p>
            <ul class="flex flex-col gap-2.5">
              <li class="flex items-start gap-2.5 text-sm text-ink-2">
                <span
                  class="mt-px flex size-[18px] shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary"
                  aria-hidden="true"
                  ><ng-icon name="lucideCheck" size="11"
                /></span>
                {{
                  domain.renewsOn
                    ? 'Renouvelé automatiquement le ' + formatDate(domain.renewsOn)
                    : domain.managedByWeboria
                      ? 'Inclus dans votre formule'
                      : domain.type === 'SUBDOMAIN'
                        ? 'Adresse gratuite incluse dans votre formule'
                        : 'Domaine relié à votre site'
                }}
              </li>
              <li class="flex items-start gap-2.5 text-sm text-ink-2">
                <span
                  class="mt-px flex size-[18px] shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary"
                  aria-hidden="true"
                  ><ng-icon name="lucideCheck" size="11"
                /></span>
                {{
                  domain.type === 'CUSTOM' && !domain.managedByWeboria
                    ? 'Certificat SSL géré pour vous'
                    : 'DNS et certificat SSL gérés pour vous'
                }}
              </li>
            </ul>
          } @else {
            <p class="text-sm text-muted">Aucune adresse active pour le moment.</p>
          }
          <div class="flex flex-wrap items-center gap-2">
            <a vtButton variant="secondary" size="sm" routerLink="/abonnement/domaines">
              Ajouter un domaine
            </a>
            <a
              vtButton
              variant="ghost"
              size="sm"
              routerLink="/abonnement/domaines"
              [fragment]="data.domain?.managedByWeboria ? 'transfert' : 'relier'"
            >
              Transférer
            </a>
          </div>
        </vt-card>

        <vt-card>
          <h2 class="text-base font-semibold">Moyen de paiement</h2>
          @if (data.subscription?.card; as card) {
            <div class="flex items-center gap-3 rounded-tile bg-background p-3.5">
              <span
                class="flex h-8 w-12 shrink-0 items-center justify-center rounded-[6px] bg-ink text-xs font-bold text-surface"
                aria-hidden="true"
                >{{ cardLabel(card.brand) }}</span
              >
              <span class="flex flex-1 flex-col gap-0.5">
                <span class="text-sm font-semibold whitespace-nowrap"
                  >Carte finissant par {{ card.last4 }}</span
                >
                <span class="text-xs text-muted"
                  >Expire en {{ pad(card.expMonth) }}/{{ card.expYear % 100 }}</span
                >
              </span>
              @if (isOwner()) {
                <button
                  vtButton
                  variant="ghost"
                  size="sm"
                  class="text-primary"
                  (click)="openPortal({ flow: 'payment_method' })"
                >
                  Modifier
                </button>
              }
            </div>
          } @else {
            <p class="text-sm text-muted">
              {{
                data.enabled ? 'Aucune carte enregistrée.' : 'Le paiement en ligne arrive bientôt.'
              }}
            </p>
          }
          <dl class="flex flex-col gap-2 text-[13px]">
            @if (data.subscription; as subscription) {
              <div class="flex gap-2">
                <dt class="w-28 shrink-0 text-muted">
                  {{
                    subscription.cancelAtPeriodEnd ? 'Fin de l’abonnement' : 'Prochain prélèvement'
                  }}
                </dt>
                <dd class="font-medium">{{ nextCharge() }}</dd>
              </div>
            }
            @if (data.billingName) {
              <div class="flex gap-2">
                <dt class="w-28 shrink-0 text-muted">Facturation</dt>
                <dd class="font-medium">{{ data.billingName }}</dd>
              </div>
            }
            <div class="flex gap-2">
              <dt class="w-28 shrink-0 text-muted">Résiliation</dt>
              <dd class="font-medium">En ligne, à la fin de la période payée</dd>
            </div>
          </dl>
        </vt-card>

        <vt-card class="gap-0.5">
          <div class="flex items-center justify-between gap-3">
            <h2 class="text-base font-semibold">Factures</h2>
            @if (data.invoices.length && isOwner()) {
              <button
                vtButton
                variant="ghost"
                size="sm"
                class="text-primary"
                (click)="openPortal({ flow: 'home' })"
              >
                <ng-icon name="lucideDownload" size="14" aria-hidden="true" />
                Tout télécharger
              </button>
            }
          </div>
          @if (data.invoices.length) {
            <table class="w-full text-[13px]">
              <caption class="sr-only">
                Vos dernières factures
              </caption>
              <thead>
                <tr class="text-xs font-semibold text-faint">
                  <th scope="col" class="py-2 pt-3 text-left font-semibold">Date</th>
                  <th scope="col" class="py-2 pt-3 text-right font-semibold">Montant</th>
                  <th scope="col" class="py-2 pt-3 text-right font-semibold">Statut</th>
                  <th scope="col" class="w-11 py-2 pt-3"><span class="sr-only">PDF</span></th>
                </tr>
              </thead>
              <tbody>
                @for (invoice of data.invoices; track invoice.id) {
                  <tr class="border-b border-line-soft">
                    <td class="py-2.5 text-ink-2">{{ formatShort(invoice.issuedAt) }}</td>
                    <td class="py-2.5 text-right font-semibold">
                      {{ euros(invoice.amountInclTaxCents) }}
                    </td>
                    <td class="py-2.5 text-right">
                      <vt-badge [tone]="invoiceBadges[invoice.status].tone">{{
                        invoiceBadges[invoice.status].label
                      }}</vt-badge>
                    </td>
                    <td class="py-2.5 text-right">
                      @if (!invoice.pdfUrl) {
                        <span class="text-faint">Indisponible</span>
                      } @else {
                        <a
                          [href]="invoice.pdfUrl"
                          target="_blank"
                          rel="noopener"
                          class="font-semibold text-primary hover:text-primary-dark"
                        >
                          PDF<span class="sr-only">
                            de la facture du {{ formatShort(invoice.issuedAt) }} (nouvel
                            onglet)</span
                          >
                        </a>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          } @else {
            <p class="pt-3 text-sm text-muted">
              Vos factures apparaîtront ici après le premier paiement.
            </p>
          }
        </vt-card>
      </div>

      @if (data.subscription && isOwner()) {
        <vt-card class="sm:flex-row sm:items-center">
          <div class="flex flex-1 flex-col gap-1">
            <h2 class="text-sm font-semibold">
              {{
                data.subscription.cancelAtPeriodEnd
                  ? 'Résiliation programmée'
                  : 'Mettre en pause ou résilier'
              }}
            </h2>
            <p class="text-[13px] text-muted">
              {{
                data.subscription.cancelAtPeriodEnd
                  ? 'Votre site reste en ligne jusqu’au ' +
                    nextChargeDate() +
                    '. Vous pouvez reprendre votre abonnement d’ici là.'
                  : 'Votre site reste en ligne jusqu’à la fin de la période payée. Vos données restent exportables à tout moment.'
              }}
            </p>
          </div>
          <div class="flex flex-wrap gap-2">
            <button
              vtButton
              variant="secondary"
              size="sm"
              aria-disabled="true"
              title="Bientôt disponible"
            >
              <ng-icon name="lucideDownload" size="14" aria-hidden="true" />
              Exporter mes données
            </button>
            @if (data.subscription.cancelAtPeriodEnd) {
              <button
                vtButton
                size="sm"
                [attr.aria-disabled]="pending() || null"
                (click)="openPortal({ flow: 'home' })"
              >
                Reprendre mon abonnement
              </button>
            } @else {
              <button
                vtButton
                variant="danger"
                size="sm"
                [attr.aria-disabled]="pending() || null"
                (click)="openPortal({ flow: 'cancel' })"
              >
                Résilier
              </button>
            }
          </div>
        </vt-card>
      }
    } @else if (loadError()) {
      <vt-card>
        <p class="text-sm text-danger-ink">{{ loadError() }}</p>
        <button vtButton variant="secondary" size="sm" class="self-start" (click)="load()">
          Réessayer
        </button>
      </vt-card>
    } @else {
      <p class="flex items-center gap-2 text-sm text-muted">
        <ng-icon name="lucideLoaderCircle" size="16" class="animate-spin" aria-hidden="true" />
        Chargement de votre abonnement…
      </p>
    }
  `,
})
export class BillingPage {
  private readonly api = inject(BillingApi);
  private readonly site = inject(SiteContext);
  private readonly document = inject(DOCUMENT);
  private readonly router = inject(Router);
  private readonly query = toSignal(
    inject(ActivatedRoute).queryParamMap.pipe(map((params) => params)),
  );

  protected readonly plans = PLAN_IDS;
  protected readonly details = PLAN_DETAILS;
  protected readonly invoiceBadges = INVOICE_BADGES;
  protected readonly intervals = [
    { value: 'MONTH' as const, label: 'Mensuel' },
    { value: 'YEAR' as const, label: 'Annuel, 2 mois offerts' },
  ];

  protected readonly billing = signal<BillingResponse | null>(null);
  protected readonly loadError = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  private readonly errorBox = viewChild<ElementRef<HTMLElement>>('errorBox');
  private readonly injector = inject(Injector);
  protected readonly pending = signal(false);
  protected readonly interval = signal<BillingInterval>('MONTH');
  protected readonly isOwner = computed(() => this.site.site()?.role === 'OWNER');

  /** Arrivée depuis une page réservée (`?fonction=leads`) : formule qui la débloque. */
  protected readonly featureNotice = computed(() => {
    const feature = this.query()?.get('fonction') as PlanFeature | null;
    if (!feature || !(PLAN_FEATURES as readonly string[]).includes(feature)) return null;
    return `${FEATURE_LABELS[feature]} est disponible avec la formule ${PLAN_DETAILS[planFor(feature)].label}.`;
  });
  /** Retour de Stripe, lu à l'arrivée (le paramètre est ensuite retiré de l'adresse). */
  protected readonly returnNotice = signal(
    ['paiement', 'portail'].some((key) => !!inject(ActivatedRoute).snapshot.queryParamMap.get(key)),
  );

  /** Souscrire ou changer : propriétaire, paiement configuré. */
  protected readonly canChoose = computed(() => this.isOwner() && !!this.billing()?.enabled);

  constructor() {
    void this.load();
    if (this.returnNotice()) {
      // Retour de Stripe : les webhooks peuvent arriver juste après, on relit une fois. Le
      // paramètre est retiré de l'adresse : un rechargement ne réaffiche pas le message.
      setTimeout(() => void this.load(), 3_000);
      void this.router.navigate([], { queryParams: {}, replaceUrl: true });
    }
  }

  async load(): Promise<void> {
    const siteId = this.site.siteId();
    if (!siteId) return;
    this.loadError.set(null);
    try {
      const data = await this.api.get(siteId);
      this.billing.set(data);
      if (data.subscription) this.interval.set(data.subscription.interval);
    } catch (error) {
      this.loadError.set(apiErrorMessage(error, 'Impossible de charger votre abonnement.'));
    }
  }

  /** Formule en cours, quelle que soit la période affichée (badge « Actuelle »). */
  protected isCurrentPlan(plan: PlanId): boolean {
    const data = this.billing();
    if (!data) return false;
    const subscription = data.subscription;
    if (subscription && !REPLACEABLE.includes(subscription.status))
      return subscription.plan === plan;
    return !subscription && data.plan === plan;
  }

  /** Formule et période en cours : rien à choisir sur cette carte. */
  protected isCurrent(plan: PlanId): boolean {
    const data = this.billing();
    if (!data) return false;
    const subscription = data.subscription;
    if (subscription && !REPLACEABLE.includes(subscription.status)) {
      return subscription.plan === plan && subscription.interval === this.interval();
    }
    return !subscription && data.plan === plan && this.interval() === 'MONTH';
  }

  protected planClass(plan: PlanId): string {
    return cn(
      'flex flex-col gap-[18px] rounded-card bg-surface p-6',
      this.isCurrentPlan(plan) ? 'border-2 border-primary p-[23px]' : 'border border-line',
    );
  }

  protected price(plan: PlanId): string {
    return String(PLAN_PRICE_CENTS[plan][this.interval()] / 100);
  }

  protected priceUnit(): string {
    return this.interval() === 'MONTH' ? '€ HT par mois' : '€ HT par an';
  }

  protected actionLabel(plan: PlanId): string {
    const subscription = this.billing()?.subscription;
    if (subscription?.plan === plan) {
      return this.interval() === 'YEAR' ? 'Passer à l’annuel' : 'Passer au mensuel';
    }
    return `Passer à ${PLAN_DETAILS[plan].label}`;
  }

  /** Abonnement en cours : confirmation dans le portail Stripe ; sinon, Checkout. */
  protected async choose(plan: PlanId): Promise<void> {
    const siteId = this.site.siteId();
    const data = this.billing();
    if (!siteId || !data || !this.canChoose() || this.pending()) return;
    const subscription = data.subscription;
    // Abonnement en cours : changement dans le portail. Terminé ou impayé après relances :
    // nouvel abonnement par Checkout (il remplace l'impayé une fois payé).
    const active = subscription && !REPLACEABLE.includes(subscription.status);
    if (active) {
      await this.openPortal({ flow: 'change_plan', plan, interval: this.interval() });
      return;
    }
    await this.redirect(() => this.api.checkout(siteId, { plan, interval: this.interval() }));
  }

  protected async openPortal(request: PortalRequest): Promise<void> {
    const siteId = this.site.siteId();
    if (!siteId || this.pending()) return;
    await this.redirect(
      () => this.api.portal(siteId, request),
      'La gestion de votre abonnement est indisponible pour le moment. Réessayez.',
    );
  }

  /** Marque de la carte (« VISA »), comme le portail Stripe. */
  protected cardLabel(brand: string): string {
    const labels: Record<string, string> = { visa: 'VISA', mastercard: 'MC', amex: 'AMEX' };
    return labels[brand] ?? 'CB';
  }

  protected nextChargeDate(): string {
    const end = this.billing()?.subscription?.currentPeriodEnd;
    return end ? frenchDate(new Date(end), 'long', 'if-other') : '';
  }

  protected nextCharge(): string {
    const subscription = this.billing()?.subscription;
    if (!subscription) return '';
    const date = this.nextChargeDate();
    if (subscription.cancelAtPeriodEnd) return date;
    const amount = formatEuros(PLAN_PRICE_CENTS[subscription.plan][subscription.interval], {
      round: true,
    });
    return date ? `${date}, ${amount} HT` : `${amount} HT`;
  }

  protected formatDate(day: string): string {
    return frenchDate(new Date(day), 'long');
  }

  protected formatShort(iso: string): string {
    return frenchDate(new Date(iso), 'short');
  }

  protected euros(cents: number): string {
    return formatEuros(cents);
  }

  protected pad(month: number): string {
    return String(month).padStart(2, '0');
  }

  private async redirect(
    open: () => Promise<{ url: string }>,
    fallback = 'Le paiement est indisponible pour le moment. Réessayez.',
  ): Promise<void> {
    this.pending.set(true);
    this.error.set(null);
    try {
      const { url } = await open();
      if (!isStripeUrl(url)) throw new Error('URL inattendue');
      this.document.location.assign(url);
    } catch (error) {
      this.error.set(apiErrorMessage(error, fallback));
      this.pending.set(false);
      // Le message est en haut de page : il est ramené sous les yeux (et lu).
      afterNextRender(
        () => {
          const box = this.errorBox()?.nativeElement;
          box?.scrollIntoView({ block: 'start', behavior: 'smooth' });
          box?.focus({ preventScroll: true });
        },
        { injector: this.injector },
      );
    }
  }
}
