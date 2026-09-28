import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import { slugify, slugIssue } from '@vitrio/site-schema';
import type { SlugAvailabilityResponse } from '@vitrio/shared-types';
import { Badge, Button, IconTile, type VitrioIconName } from '@vitrio/ui';
import { debounceTime, distinctUntilChanged, filter } from 'rxjs';
import { apiErrorMessage } from '../core/http-errors';
import { OnboardingFooter, OnboardingHeading } from './onboarding-footer';
import { OnboardingStore } from './onboarding-store';

const INFO: readonly { icon: VitrioIconName; title: string; text: string }[] = [
  {
    icon: 'lucideShieldCheck',
    title: 'Sécurisé d’office',
    text: 'Certificat SSL et DNS configurés automatiquement.',
  },
  {
    icon: 'lucideGlobe',
    title: 'Votre nom de domaine',
    text: 'Réserver votre propre adresse (.fr, .com) arrive très bientôt.',
  },
  {
    icon: 'lucideLink2',
    title: 'Déjà un domaine ?',
    text: 'Vous pourrez le relier depuis votre tableau de bord, on vous guide.',
  },
];

/**
 * Étape 4 : adresse du site (maquette Onb4Domaine). Pour l'instant le sous-domaine gratuit
 * `<slug>.vitrio.fr` ; la recherche et l'achat de domaine arrivent à l'étape 12.
 */
@Component({
  selector: 'vt-domain-step',
  imports: [FormsModule, NgIcon, Badge, Button, IconTile, OnboardingFooter, OnboardingHeading],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-1 flex-col' },
  template: `
    <div class="flex flex-1 flex-col items-center gap-[26px] px-5 py-8 lg:px-40 lg:py-10">
      <vt-onboarding-heading
        title="Choisissez l’adresse de votre site"
        subtitle="Votre site est en ligne dès aujourd’hui à cette adresse gratuite. Vous pourrez y relier votre propre nom de domaine."
      />

      <form class="flex w-full max-w-[760px] flex-col gap-2.5 sm:flex-row" (ngSubmit)="check()">
        <label
          class="flex h-[52px] min-w-0 flex-1 items-center gap-2.5 rounded-tile border-2 border-primary bg-surface px-4 focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-primary"
        >
          <ng-icon name="lucideGlobe" size="18" class="shrink-0 text-faint" aria-hidden="true" />
          <input
            class="min-w-0 flex-1 bg-transparent text-base font-semibold outline-none"
            aria-label="Adresse du site"
            name="slug"
            autocomplete="off"
            spellcheck="false"
            maxlength="63"
            [ngModel]="slug()"
            (ngModelChange)="onInput($event)"
          />
          <span class="shrink-0 text-base font-semibold text-muted">.{{ baseDomain() }}</span>
        </label>
        <button vtButton variant="dark" type="submit" class="h-[52px]">Vérifier</button>
      </form>

      <div class="w-full max-w-[760px] overflow-hidden rounded-card border border-line bg-surface">
        <div
          class="flex items-center gap-3.5 border-b border-line-soft px-[18px] py-4"
          [class]="result()?.available ? 'bg-row-active' : 'bg-surface'"
          aria-live="polite"
        >
          <span
            class="flex size-[18px] shrink-0 items-center justify-center rounded-full border-2"
            [class]="result()?.available ? 'border-primary' : 'border-field-border'"
            aria-hidden="true"
          >
            @if (result()?.available) {
              <span class="size-2 rounded-full bg-primary"></span>
            }
          </span>
          <span class="min-w-0 flex-1 text-base font-semibold break-all">{{ host() }}</span>
          @if (checking()) {
            <ng-icon
              name="lucideLoaderCircle"
              size="16"
              class="animate-spin text-faint"
              aria-hidden="true"
            />
            <span class="sr-only">Vérification…</span>
          } @else if (result(); as result) {
            @if (result.available) {
              <vt-badge tone="green">Disponible</vt-badge>
            } @else {
              <vt-badge tone="neutral">{{ result.reason ?? 'Indisponible' }}</vt-badge>
            }
          }
          <span class="hidden w-40 text-right text-sm font-semibold text-primary-dark sm:inline"
            >Gratuit</span
          >
        </div>
        <div class="flex items-center gap-3.5 px-[18px] py-4 opacity-55">
          <span
            class="size-[18px] shrink-0 rounded-full border-2 border-field-border"
            aria-hidden="true"
          ></span>
          <span class="flex-1 text-base font-semibold">{{ candidate() || 'votre-nom' }}.fr</span>
          <vt-badge tone="neutral">Bientôt</vt-badge>
          <span class="hidden w-40 text-right text-sm font-semibold text-ink-2 sm:inline"
            >Nom de domaine</span
          >
        </div>
      </div>

      <div class="grid w-full max-w-[760px] gap-3.5 sm:grid-cols-3">
        @for (item of info; track item.title) {
          <div class="flex flex-col gap-2 rounded-card border border-line bg-surface p-5">
            <vt-icon-tile [icon]="item.icon" />
            <span class="text-sm font-semibold">{{ item.title }}</span>
            <span class="text-[13px] leading-[1.45] text-muted">{{ item.text }}</span>
          </div>
        }
      </div>

      <div aria-live="polite" class="contents">
        @if (error()) {
          <p
            class="rounded-field bg-danger-soft px-3.5 py-2.5 text-[13px] font-medium text-danger-ink"
          >
            {{ error() }}
          </p>
        }
      </div>
    </div>

    <vt-onboarding-footer
      [step]="4"
      back="/inscription/style"
      [disabled]="!result()?.available"
      [pending]="pending()"
      (continued)="submit()"
    />
  `,
})
export class DomainStep {
  private readonly store = inject(OnboardingStore);
  private readonly router = inject(Router);

  protected readonly info = INFO;
  protected readonly baseDomain = computed(() => this.store.state()?.baseDomain ?? 'vitrio.fr');
  protected readonly slug = signal(this.store.state()?.suggestedSlug ?? '');
  /** Adresse normalisée (sans accents ni espaces), vérifiée et enregistrée. */
  protected readonly candidate = computed(() => slugify(this.slug()));
  protected readonly host = computed(
    () => `${this.candidate() || 'votre-nom'}.${this.baseDomain()}`,
  );
  protected readonly result = signal<SlugAvailabilityResponse | null>(null);
  protected readonly checking = signal(false);
  protected readonly pending = signal(false);
  protected readonly error = signal<string | null>(null);

  constructor() {
    // Vérification pendant la frappe ; la saisie est normalisée (sans accents ni espaces).
    toObservable(this.slug)
      .pipe(
        debounceTime(400),
        distinctUntilChanged(),
        filter((slug) => slug.length > 0),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe(() => void this.check());
  }

  protected onInput(value: string): void {
    this.slug.set(value);
    // Tant que la nouvelle saisie n'est pas vérifiée, on ne peut pas continuer avec l'ancienne.
    this.result.set(null);
  }

  protected async check(): Promise<void> {
    const slug = this.candidate();
    const issue = slugIssue(slug);
    if (issue) {
      this.result.set({ slug, available: false, reason: issue });
      return;
    }
    this.checking.set(true);
    try {
      const result = await this.store.slugAvailability(slug);
      // Réponse d'une saisie dépassée : ignorée.
      if (result.slug === this.candidate()) this.result.set(result);
    } catch {
      this.result.set(null);
    } finally {
      this.checking.set(false);
    }
  }

  protected async submit(): Promise<void> {
    if (this.pending()) return;
    if (!this.result()?.available) {
      await this.check();
      if (!this.result()?.available) return;
    }
    this.pending.set(true);
    this.error.set(null);
    try {
      const slug = this.candidate();
      this.slug.set(slug);
      await this.store.save('domain', { slug });
      await this.router.navigate(['/inscription', 'formule']);
    } catch (error) {
      this.error.set(apiErrorMessage(error, 'Enregistrement impossible. Réessayez.'));
      await this.check();
    } finally {
      this.pending.set(false);
    }
  }
}
