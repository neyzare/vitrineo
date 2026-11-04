import { DOCUMENT } from '@angular/common';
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
import { type DomainStep as DomainAnswer, slugify, slugIssue } from '@weboria/site-schema';
import {
  type DomainSuggestion,
  normalizeCustomHostname,
  type SlugAvailabilityResponse,
} from '@weboria/shared-types';
import { Badge, Button, Field, IconTile, TextInput } from '@weboria/ui';
import { debounceTime, distinctUntilChanged, filter } from 'rxjs';
import { injectFocusLater } from '../core/focus';
import { apiErrorMessage } from '../core/http-errors';
import { DomainSuggestions } from '../domains/domain-suggestions';
import { DomainsApi } from '../domains/domains-api';
import { OnboardingFooter, OnboardingHeading } from './onboarding-footer';
import { OnboardingStore } from './onboarding-store';

/** Choix en cours : domaine inclus (nom), adresse gratuite, ou domaine à relier. */
type Selection =
  { kind: 'purchase'; hostname: string } | { kind: 'subdomain' } | { kind: 'connect' };

/**
 * Étape 4 : adresse du site (maquette Onb4Domaine). Le domaine inclus dans la formule
 * (commandé après le premier paiement), l'adresse gratuite `<slug>.weboria.fr` seule, ou un
 * domaine que l'artisan possède déjà (relié après la mise en ligne). L'adresse gratuite est
 * toujours créée : c'est elle qui sert tant que le domaine n'est pas actif.
 */
@Component({
  selector: 'vt-domain-step',
  imports: [
    FormsModule,
    NgIcon,
    Badge,
    Button,
    Field,
    IconTile,
    TextInput,
    DomainSuggestions,
    OnboardingFooter,
    OnboardingHeading,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-1 flex-col' },
  template: `
    <div class="flex flex-1 flex-col items-center gap-[26px] px-5 py-8 lg:px-40 lg:py-10">
      <vt-onboarding-heading
        title="Choisissez votre nom de domaine"
        subtitle="C’est l’adresse de votre site. Il est inclus dans votre formule et vous appartient."
      />

      <form
        class="flex w-full max-w-[760px] flex-col gap-2.5 sm:flex-row"
        role="search"
        (ngSubmit)="search()"
      >
        <label
          class="flex h-[52px] w-full min-w-0 items-center gap-2.5 rounded-tile border-2 border-primary sm:flex-1 bg-surface px-4 focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-primary"
        >
          <ng-icon name="lucideGlobe" size="18" class="shrink-0 text-primary" aria-hidden="true" />
          <input
            class="min-w-0 flex-1 bg-transparent text-base font-semibold outline-none"
            aria-label="Nom de domaine"
            name="query"
            autocomplete="off"
            spellcheck="false"
            maxlength="100"
            [(ngModel)]="query"
          />
        </label>
        <button vtButton variant="dark" type="submit" class="h-[52px]" [disabled]="searching()">
          Rechercher
        </button>
      </form>

      <fieldset
        class="w-full max-w-[760px] overflow-hidden rounded-card border border-line bg-surface"
        [attr.aria-busy]="searching()"
      >
        <legend class="sr-only">Adresse du site</legend>
        @if (searching() && !suggestions().length) {
          <p class="flex items-center gap-2.5 px-[18px] py-4 text-sm text-muted">
            <ng-icon name="lucideLoaderCircle" size="16" class="animate-spin" aria-hidden="true" />
            Recherche des noms disponibles…
          </p>
        }
        <vt-domain-suggestions
          [suggestions]="suggestions()"
          [selected]="purchaseHostname()"
          (selectedChange)="selectPurchase($event)"
        />
        <label
          class="flex cursor-pointer items-center gap-3.5 px-[18px] py-4"
          [class.border-t]="suggestions().length > 0"
          [class.border-line-soft]="suggestions().length > 0"
          [class.bg-row-active]="selection().kind === 'subdomain'"
        >
          <input
            type="radio"
            class="size-[18px] shrink-0 accent-primary"
            name="domaine"
            [checked]="selection().kind === 'subdomain'"
            (change)="selection.set({ kind: 'subdomain' })"
          />
          <span class="min-w-0 flex-1 text-base font-semibold [overflow-wrap:anywhere]">{{
            freeHost()
          }}</span>
          <vt-badge tone="neutral">Sans nom de domaine</vt-badge>
          <span class="sr-only sm:hidden">Adresse gratuite</span>
          <span class="hidden w-40 text-right text-sm font-semibold text-ink-2 sm:inline"
            >Adresse gratuite</span
          >
        </label>
      </fieldset>

      <div aria-live="polite" class="contents">
        @if (searchError()) {
          <p class="w-full max-w-[760px] text-[13px] text-muted">{{ searchError() }}</p>
        }
      </div>

      @if (selection().kind === 'subdomain') {
        <div class="flex w-full max-w-[760px] flex-col gap-2">
          <label class="text-[13px] font-semibold text-ink-2" for="slug">Adresse gratuite</label>
          <div
            class="flex h-11 items-center gap-2 rounded-field border border-field-border bg-surface px-3.5 focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-primary"
          >
            <input
              id="slug"
              class="min-w-0 flex-1 bg-transparent text-base outline-none lg:text-[15px]"
              name="slug"
              autocomplete="off"
              spellcheck="false"
              maxlength="63"
              aria-describedby="slug-status"
              [ngModel]="slug()"
              (ngModelChange)="onSlugInput($event)"
            />
            <span class="shrink-0 text-base text-muted lg:text-[15px]">.{{ baseDomain() }}</span>
          </div>
          <p id="slug-status" class="text-[13px]" aria-live="polite">
            @if (!candidateSlug()) {
              <span class="text-error">Saisissez une adresse.</span>
            } @else if (checkingSlug()) {
              <span class="text-muted">Vérification…</span>
            } @else if (slugResult(); as result) {
              @if (result.available) {
                <span class="text-primary-dark">Adresse disponible.</span>
              } @else {
                <span class="text-error">{{ result.reason ?? 'Adresse indisponible.' }}</span>
              }
            }
          </p>
        </div>
      }

      @if (selection().kind === 'connect') {
        <vt-field
          class="w-full max-w-[760px]"
          label="Votre nom de domaine"
          controlId="own-domain"
          [error]="ownDomainError() ?? undefined"
          hint="Votre site est en ligne tout de suite sur son adresse gratuite. Après la mise en ligne, on vous indique les réglages DNS à faire chez votre hébergeur de domaine."
          #ownField="vtField"
        >
          <input
            vtInput
            id="own-domain"
            name="ownDomain"
            autocomplete="off"
            spellcheck="false"
            placeholder="mon-entreprise.fr"
            [attr.aria-invalid]="ownDomainError() ? true : null"
            [attr.aria-describedby]="ownField.describedBy()"
            [(ngModel)]="ownDomain"
            (ngModelChange)="ownDomainError.set(null); ownDomainValue.set($event)"
          />
        </vt-field>
      }

      <div class="grid w-full max-w-[760px] gap-3.5 sm:grid-cols-3">
        <div class="flex flex-col gap-2 rounded-card border border-line bg-surface p-5">
          <vt-icon-tile icon="lucideLock" />
          <span class="text-sm font-semibold">Sécurisé d’office</span>
          <span class="text-[13px] leading-[1.45] text-muted"
            >Certificat SSL et DNS configurés automatiquement.</span
          >
        </div>
        <div class="flex flex-col gap-2 rounded-card border border-line bg-surface p-5">
          <vt-icon-tile icon="lucideMail" />
          <span class="text-sm font-semibold">Adresse e-mail pro</span>
          <span class="text-[13px] leading-[1.45] text-muted [overflow-wrap:anywhere]"
            >contact&#64;{{ mailDomain() }} avec la formule Pro.</span
          >
        </div>
        <button
          type="button"
          class="flex flex-col gap-2 rounded-card border bg-surface p-5 text-left transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          [class]="selection().kind === 'connect' ? 'border-primary' : 'border-line'"
          [attr.aria-pressed]="selection().kind === 'connect'"
          (click)="selectConnect()"
        >
          <vt-icon-tile icon="lucideExternalLink" />
          <span class="text-sm font-semibold">Déjà un domaine ?</span>
          <span class="text-[13px] leading-[1.45] text-muted"
            >Connectez-le en quelques minutes, on vous guide.</span
          >
        </button>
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
      [disabled]="!canContinue()"
      [pending]="pending()"
      (continued)="submit()"
    />
  `,
})
export class DomainStep {
  private readonly store = inject(OnboardingStore);
  private readonly domains = inject(DomainsApi);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly focusLater = injectFocusLater();

  private readonly saved = this.store.answers().domain;

  protected readonly baseDomain = computed(() => this.store.state()?.baseDomain ?? 'weboria.fr');
  protected query = this.initialQuery();
  protected readonly suggestions = signal<DomainSuggestion[]>([]);
  protected readonly searching = signal(false);
  protected readonly searchError = signal<string | null>(null);
  protected readonly selection = signal<Selection>(this.initialSelection());

  /** Sous-domaine gratuit (toujours créé), proposé par le serveur ou modifié ici. */
  protected readonly slug = signal(this.store.state()?.suggestedSlug ?? '');
  protected readonly candidateSlug = computed(() => slugify(this.slug()));
  protected readonly freeHost = computed(
    () => `${this.candidateSlug() || 'votre-nom'}.${this.baseDomain()}`,
  );
  protected readonly slugResult = signal<SlugAvailabilityResponse | null>(null);
  protected readonly checkingSlug = signal(false);

  protected readonly pending = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly purchaseHostname = computed(() => {
    const selection = this.selection();
    return selection.kind === 'purchase' ? selection.hostname : null;
  });
  protected ownDomain = this.saved?.choice?.kind === 'connect' ? this.saved.choice.hostname : '';
  protected readonly ownDomainError = signal<string | null>(null);
  /** Domaine affiché dans la carte « Adresse e-mail pro » : jamais un nom déjà pris. */
  protected readonly ownDomainValue = signal(this.ownDomain);
  protected readonly mailDomain = computed(
    () =>
      this.purchaseHostname() ||
      (this.selection().kind === 'connect' && normalizeCustomHostname(this.ownDomainValue())) ||
      this.suggestions().find((item) => item.included)?.hostname ||
      'votre-entreprise.fr',
  );

  protected readonly canContinue = computed(() => {
    const selection = this.selection();
    if (selection.kind === 'purchase') return selection.hostname !== '';
    if (selection.kind === 'subdomain') return this.slugResult()?.available === true;
    return true;
  });

  constructor() {
    void this.search();
    void this.checkSlug();
    // Adresse gratuite vérifiée pendant la frappe (saisie normalisée).
    toObservable(this.slug)
      .pipe(
        debounceTime(400),
        distinctUntilChanged(),
        filter((slug) => slug.length > 0),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe(() => void this.checkSlug());
  }

  private initialQuery(): string {
    const choice = this.saved?.choice;
    if (choice?.kind === 'purchase') return choice.hostname;
    // Comme la maquette : le nom sous forme d'adresse (« plomberie-martin »).
    return slugify(
      this.store.answers().activity?.businessName ?? this.store.state()?.suggestedSlug ?? '',
    );
  }

  private initialSelection(): Selection {
    const choice = this.saved?.choice;
    if (choice?.kind === 'purchase') return { kind: 'purchase', hostname: choice.hostname };
    if (choice?.kind === 'connect') return { kind: 'connect' };
    // Réponse déjà enregistrée sans domaine : l'adresse gratuite avait été choisie.
    return this.saved ? { kind: 'subdomain' } : { kind: 'purchase', hostname: '' };
  }

  protected async search(): Promise<void> {
    const siteId = this.store.siteId();
    const query = this.query.trim();
    if (!siteId || !query || this.searching()) return;
    this.searching.set(true);
    this.searchError.set(null);
    try {
      const { suggestions } = await this.domains.search(siteId, query);
      this.suggestions.set(suggestions);
      const selection = this.selection();
      const current = selection.kind === 'purchase' ? selection.hostname : null;
      // Premier nom inclus sélectionné d'office (comme la maquette), sauf autre choix fait.
      if (
        current !== null &&
        !suggestions.some((item) => item.included && item.hostname === current)
      ) {
        const first = suggestions.find((item) => item.included);
        this.selection.set(
          first ? { kind: 'purchase', hostname: first.hostname } : { kind: 'subdomain' },
        );
      }
      if (!suggestions.some((item) => item.included)) {
        this.searchError.set(
          'Aucun nom inclus disponible pour cette recherche : essayez une variante.',
        );
      }
    } catch (error) {
      this.searchError.set(apiErrorMessage(error, 'Recherche impossible pour le moment.'));
      if (this.selection().kind === 'purchase' && !this.purchaseHostname()) {
        this.selection.set({ kind: 'subdomain' });
      }
    } finally {
      this.searching.set(false);
    }
  }

  /** Le champ du domaine s'affiche plus haut : le focus y va (clavier, lecteur d'écran). */
  protected selectConnect(): void {
    this.selection.set({ kind: 'connect' });
    this.focusLater('#own-domain');
  }

  protected selectPurchase(hostname: string | null): void {
    if (hostname) this.selection.set({ kind: 'purchase', hostname });
  }

  protected onSlugInput(value: string): void {
    this.slug.set(value);
    // Tant que la nouvelle saisie n'est pas vérifiée, on ne peut pas continuer avec l'ancienne.
    this.slugResult.set(null);
  }

  private async checkSlug(): Promise<void> {
    const slug = this.candidateSlug();
    if (!slug) return;
    const issue = slugIssue(slug);
    if (issue) {
      this.slugResult.set({ slug, available: false, reason: issue });
      return;
    }
    this.checkingSlug.set(true);
    try {
      const result = await this.store.slugAvailability(slug);
      // Réponse d'une saisie dépassée : ignorée.
      if (result.slug === this.candidateSlug()) this.slugResult.set(result);
    } catch {
      this.slugResult.set(null);
    } finally {
      this.checkingSlug.set(false);
    }
  }

  protected async submit(): Promise<void> {
    if (this.pending()) return;
    const selection = this.selection();
    let choice: DomainAnswer['choice'];
    if (selection.kind === 'purchase') {
      if (!selection.hostname) return;
      choice = { kind: 'purchase', hostname: selection.hostname };
    } else if (selection.kind === 'connect') {
      const hostname = normalizeCustomHostname(this.ownDomain);
      if (!hostname) {
        this.ownDomainError.set('Saisissez votre nom de domaine, par exemple mon-entreprise.fr.');
        this.document.getElementById('own-domain')?.focus();
        return;
      }
      choice = { kind: 'connect', hostname };
    }
    this.pending.set(true);
    this.error.set(null);
    try {
      const slug = this.candidateSlug();
      await this.store.save('domain', { slug, ...(choice ? { choice } : {}) });
      await this.router.navigate(['/inscription', 'formule']);
    } catch (error) {
      this.error.set(apiErrorMessage(error, 'Enregistrement impossible. Réessayez.'));
      if (selection.kind === 'subdomain') await this.checkSlug();
    } finally {
      this.pending.set(false);
    }
  }
}
