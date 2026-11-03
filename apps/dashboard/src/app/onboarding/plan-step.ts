import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DOCUMENT } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import { tradeDefinition } from '@weboria/site-schema';
import {
  PLAN_DETAILS,
  PLAN_IDS,
  ONBOARDING_ERRORS,
  PLAN_MONTHLY_PRICE_CENTS,
  type PlanId,
  SITE_STYLE_LABELS,
  stylePlan,
  VAT_RATE,
} from '@weboria/shared-types';
import { Button, cn, IconTile, type WeboriaIconName } from '@weboria/ui';
import { formatEuros } from '../core/format';
import { isStripeUrl } from '../billing/billing-api';
import { apiErrorMessage } from '../core/http-errors';
import { OnboardingFooter, OnboardingHeading } from './onboarding-footer';
import { OnboardingStore } from './onboarding-store';

/**
 * Étape 5 : formule et mise en ligne (maquette Onb5Formule). Le paiement Stripe arrive à
 * l'étape 11 ; en attendant, le site est publié sans paiement (hors production).
 */
@Component({
  selector: 'vt-plan-step',
  imports: [FormsModule, NgIcon, Button, IconTile, OnboardingFooter, OnboardingHeading],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-1 flex-col' },
  template: `
    <div class="flex flex-1 flex-col items-center gap-[26px] px-5 py-8 lg:px-40 lg:py-10">
      <vt-onboarding-heading
        title="Choisissez votre formule"
        subtitle="Votre site est mis en ligne dès la validation, sécurisé (HTTPS)."
      />

      <div class="flex w-full max-w-[1040px] flex-col gap-6 lg:flex-row lg:items-start">
        <fieldset class="flex flex-1 flex-col gap-3">
          <legend class="sr-only">Formule</legend>
          @if (requiredPlan() !== 'essentiel') {
            <p
              id="plan-required"
              class="rounded-tile border border-primary-border bg-primary-soft px-4 py-3 text-[13px] text-ink-2"
            >
              Le style <strong class="font-semibold text-ink">{{ styleLabel() }}</strong> demande la
              formule {{ details[requiredPlan()].label }} ou supérieure. Pour une autre formule,
              choisissez un autre style à l’étape Style.
            </p>
          }
          @for (id of plans; track id) {
            <label [class]="planClass(id)">
              <input
                type="radio"
                name="plan"
                class="size-[18px] accent-primary"
                [value]="id"
                [disabled]="!allowed(id)"
                [attr.aria-describedby]="allowed(id) ? null : 'plan-required'"
                [ngModel]="plan()"
                (ngModelChange)="selectPlan($event)"
              />
              <span class="flex flex-1 flex-col gap-0.5">
                <span class="text-[15px] font-semibold">{{ details[id].label }}</span>
                <span class="text-[13px] text-muted">{{ details[id].description }}</span>
              </span>
              <span class="text-base font-bold whitespace-nowrap">
                {{ price(id) }}<span class="text-xs font-medium text-muted"> HT/mois</span>
              </span>
            </label>
          }
          <div class="mt-2 flex items-start gap-3 rounded-card border border-line bg-surface p-5">
            <vt-icon-tile icon="lucideCreditCard" />
            <p class="text-sm leading-normal text-ink-2">
              @if (billingEnabled()) {
                <strong class="font-semibold text-ink">Paiement sécurisé par Stripe.</strong>
                Vous saisissez votre carte sur la page de paiement, puis votre site est mis en
                ligne.
              } @else if (freeLaunch()) {
                <strong class="font-semibold text-ink">Aucun paiement aujourd’hui.</strong>
                Le paiement en ligne n’est pas configuré sur cet environnement.
              } @else {
                <strong class="font-semibold text-ink"
                  >Paiement en ligne bientôt disponible.</strong
                >
                Votre formule est enregistrée : la mise en ligne s’ouvrira avec le paiement.
              }
            </p>
          </div>
        </fieldset>

        <section
          class="flex w-full flex-col gap-3.5 rounded-card border border-line bg-surface p-6 lg:w-[400px] lg:shrink-0"
          aria-labelledby="plan-summary"
        >
          <h2 id="plan-summary" class="text-base font-semibold">Récapitulatif</h2>
          <div class="flex items-center gap-3 rounded-tile bg-background p-3">
            <vt-icon-tile [icon]="tradeIcon()" tone="blue" size="lg" />
            <span class="flex min-w-0 flex-col gap-0.5">
              <span class="truncate text-sm font-semibold">{{ businessName() }}</span>
              <span class="truncate text-xs text-muted"
                >Style {{ styleLabel() }}, {{ host() }}</span
              >
            </span>
          </div>
          <dl class="flex flex-col gap-3.5 text-sm">
            <div class="flex justify-between gap-3">
              <dt class="text-ink-2">Formule {{ details[plan()].label }}</dt>
              <dd>{{ monthly() }}</dd>
            </div>
            <div class="flex justify-between gap-3">
              @if (purchasedDomain()) {
                <dt class="text-ink-2">Nom de domaine</dt>
                <dd>Inclus</dd>
              } @else {
                <dt class="text-ink-2">Adresse du site</dt>
                <dd>Incluse</dd>
              }
            </div>
            <div class="flex justify-between gap-3">
              <dt class="text-ink-2">Mise en ligne et maintenance</dt>
              <dd>Incluses</dd>
            </div>
            <div class="flex justify-between gap-3">
              <dt class="text-ink-2">TVA (20 %)</dt>
              <dd>{{ vat() }}</dd>
            </div>
            <div class="h-px bg-line-soft" role="presentation"></div>
            <div class="flex justify-between gap-3 text-[15px] font-bold">
              <dt>Par mois</dt>
              <dd>{{ total() }} TTC</dd>
            </div>
          </dl>
          <p class="text-[13px] leading-[1.45] text-muted">
            Résiliation en ligne, effective à la fin de la période payée.
          </p>
          <label
            class="flex min-h-11 cursor-pointer items-start gap-2.5 text-xs leading-snug text-muted"
          >
            <input
              #terms
              type="checkbox"
              class="mt-px size-4 shrink-0 cursor-pointer accent-primary"
              [attr.aria-invalid]="termsError() || null"
              [attr.aria-describedby]="termsError() ? 'plan-error' : null"
              [ngModel]="accepted()"
              (ngModelChange)="accepted.set($event); termsError.set(false)"
            />
            <span>
              J’accepte les
              <a
                href="/cgv"
                target="_blank"
                rel="noopener"
                class="font-semibold text-primary underline hover:text-primary-dark"
                >conditions générales de vente</a
              >
              et la
              <a
                href="/confidentialite"
                target="_blank"
                rel="noopener"
                class="font-semibold text-primary underline hover:text-primary-dark"
                >politique de confidentialité</a
              >.
            </span>
          </label>
          <button
            vtButton
            class="h-[50px]"
            [attr.aria-disabled]="!canLaunch() || pending() || null"
            (click)="launch()"
          >
            @if (pending()) {
              <ng-icon
                name="lucideLoaderCircle"
                size="16"
                class="animate-spin"
                aria-hidden="true"
              />
              {{ billingEnabled() ? 'Redirection vers le paiement…' : 'Mise en ligne…' }}
            } @else {
              {{ billingEnabled() ? 'Payer et mettre en ligne' : 'Mettre mon site en ligne' }}
            }
          </button>
          <div aria-live="polite" class="contents">
            @if (error()) {
              <p
                class="rounded-field bg-danger-soft px-3.5 py-2.5 text-[13px] font-medium text-danger-ink"
              >
                {{ error() }}
              </p>
            }
          </div>
        </section>
      </div>
    </div>

    <vt-onboarding-footer
      [step]="5"
      back="/inscription/domaine"
      [label]="billingEnabled() ? 'Payer et mettre en ligne' : 'Mettre en ligne'"
      [disabled]="!canLaunch()"
      [pending]="pending()"
      (continued)="launch()"
    />
  `,
})
export class PlanStep {
  private readonly store = inject(OnboardingStore);
  private readonly router = inject(Router);

  protected readonly plans = PLAN_IDS;
  protected readonly details = PLAN_DETAILS;
  /** Formule minimale du style choisi (modèle Pro ou Premium) : les inférieures sont grisées. */
  protected readonly requiredPlan = computed(() =>
    stylePlan(this.store.answers().style?.style ?? 'SOCLE'),
  );
  protected readonly plan = signal<PlanId>(
    atLeast(this.store.answers().plan?.plan ?? 'pro', this.requiredPlan()),
  );
  protected readonly accepted = signal(false);
  protected readonly termsError = signal(false);
  private readonly terms = viewChild<ElementRef<HTMLInputElement>>('terms');
  protected readonly pending = signal(false);
  protected readonly error = signal<string | null>(
    inject(ActivatedRoute).snapshot.queryParamMap.get('paiement') === 'annule'
      ? 'Paiement annulé : votre site n’est pas encore en ligne. Vous pouvez reprendre quand vous voulez.'
      : null,
  );
  private readonly document = inject(DOCUMENT);

  protected readonly freeLaunch = computed(() => this.store.state()?.freeLaunch ?? false);
  /** Paiement par Stripe Checkout, puis mise en ligne à la confirmation du paiement. */
  protected readonly billingEnabled = computed(() => this.store.state()?.billingEnabled ?? false);
  protected readonly canLaunch = computed(() => this.billingEnabled() || this.freeLaunch());
  protected readonly baseDomain = computed(() => this.store.state()?.baseDomain ?? 'weboria.fr');
  protected readonly businessName = computed(
    () => this.store.answers().activity?.businessName ?? 'Votre site',
  );
  protected readonly purchasedDomain = computed(
    () => this.store.answers().domain?.choice?.kind === 'purchase',
  );
  /** Adresse choisie : domaine inclus ou relié, sinon l'adresse gratuite. */
  protected readonly host = computed(() => {
    const domain = this.store.answers().domain;
    return domain?.choice?.hostname ?? `${domain?.slug ?? ''}.${this.baseDomain()}`;
  });
  protected readonly styleLabel = computed(
    () => SITE_STYLE_LABELS[this.store.answers().style?.style ?? 'SOCLE'],
  );
  protected readonly tradeIcon = computed(
    () => tradeDefinition(this.store.answers().trade?.trade ?? 'autre').icon as WeboriaIconName,
  );

  private readonly cents = computed(() => PLAN_MONTHLY_PRICE_CENTS[this.plan()]);
  protected readonly monthly = computed(() => formatEuros(this.cents()));
  protected readonly vat = computed(() => formatEuros(Math.round(this.cents() * VAT_RATE)));
  protected readonly total = computed(() =>
    formatEuros(this.cents() + Math.round(this.cents() * VAT_RATE)),
  );

  /** Prix des cartes, sans centimes (« 59 € ») comme la maquette. */
  protected price(id: PlanId): string {
    return formatEuros(PLAN_MONTHLY_PRICE_CENTS[id], { round: true });
  }

  protected allowed(id: PlanId): boolean {
    return atLeast(id, this.requiredPlan()) === id;
  }

  protected planClass(id: PlanId): string {
    return cn(
      'flex items-center gap-3.5 rounded-tile bg-surface p-4 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary',
      this.plan() === id ? 'border-2 border-primary p-[15px]' : 'border border-line',
      this.allowed(id) ? 'cursor-pointer' : 'cursor-not-allowed opacity-55',
    );
  }

  protected selectPlan(plan: PlanId): void {
    if (!this.allowed(plan)) return;
    this.plan.set(plan);
    this.store.save('plan', { plan }).catch((error: unknown) => {
      this.error.set(apiErrorMessage(error, 'Enregistrement impossible. Réessayez.'));
    });
  }

  protected async launch(): Promise<void> {
    if (this.pending() || !this.canLaunch()) return;
    if (!this.accepted()) {
      this.error.set('Acceptez les conditions générales pour mettre votre site en ligne.');
      this.termsError.set(true);
      // Case souvent hors de l'écran (bouton du pied de page, mobile) : on l'y amène.
      const terms = this.terms()?.nativeElement;
      terms?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      terms?.focus({ preventScroll: true });
      return;
    }
    this.pending.set(true);
    this.error.set(null);
    try {
      await this.store.save('plan', { plan: this.plan() });
      if (this.billingEnabled()) {
        const { url } = await this.store.checkout();
        if (!isStripeUrl(url)) throw new Error('URL inattendue');
        // Page de paiement Stripe ; retour sur /inscription/paiement une fois payé.
        this.document.location.assign(url);
        return;
      }
      await this.store.launch();
      await this.router.navigate(['/inscription', 'succes']);
    } catch (error) {
      if (errorCode(error) === ONBOARDING_ERRORS.slugTaken) {
        // Adresse prise entre-temps : l'écran Domaine le montre et propose d'en changer.
        await this.router.navigate(['/inscription', 'domaine']);
        return;
      }
      this.error.set(apiErrorMessage(error, 'La mise en ligne a échoué. Réessayez.'));
    } finally {
      this.pending.set(false);
    }
  }
}

/** La plus haute des deux formules (ordre de PLAN_IDS). */
function atLeast(plan: PlanId, minimum: PlanId): PlanId {
  return PLAN_IDS.indexOf(plan) < PLAN_IDS.indexOf(minimum) ? minimum : plan;
}

function errorCode(error: unknown): string | undefined {
  return error instanceof HttpErrorResponse
    ? (error.error as { code?: string } | null)?.code
    : undefined;
}
