import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import type { LaunchCheckKey, LaunchChecklistResponse } from '@weboria/shared-types';
import { Button, IconTile, type WeboriaIconName } from '@weboria/ui';
import { AuthStore } from '../core/auth/auth-store';
import { OnboardingStore } from './onboarding-store';

const CHECK_LABELS: Readonly<Record<LaunchCheckKey, string>> = {
  published: 'Site généré et publié',
  domain: 'Adresse du site active',
  ssl: 'Certificat SSL activé',
  legal: 'Mentions légales et page RGPD créées',
  sitemap: 'Plan du site prêt pour Google',
};

const NEXT: readonly { icon: WeboriaIconName; title: string; text: string; link: string }[] = [
  {
    icon: 'lucideMapPin',
    title: 'Reliez votre fiche Google',
    text: 'Vos avis s’afficheront sur votre site.',
    link: '/visibilite',
  },
  {
    icon: 'lucideImage',
    title: 'Ajoutez vos photos',
    text: 'Les chantiers récents rassurent vos visiteurs.',
    link: '/mon-site',
  },
  {
    icon: 'lucideInbox',
    title: 'Suivez vos demandes',
    text: 'Chaque demande de devis arrive dans vos prospects.',
    link: '/prospects',
  },
];

/** Nouvelles vérifications tant qu'un point n'est pas encore confirmé (cache, propagation). */
const RETRY_DELAY_MS = 2_000;
const MAX_RETRIES = 5;

/** Écran Succès (maquette Onb6Succes) : état réel du site mis en ligne, puis premiers pas. */
@Component({
  selector: 'vt-success-page',
  imports: [RouterLink, NgIcon, Button, IconTile],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'flex min-h-dvh flex-col items-center justify-center gap-7 bg-background px-5 py-10',
  },
  template: `
    <a routerLink="/" class="flex items-center gap-2.5" aria-label="Weboria, tableau de bord">
      <span
        class="flex size-[30px] items-center justify-center rounded-control bg-primary font-display text-[17px] font-extrabold text-surface"
        aria-hidden="true"
        >V</span
      >
      <span class="font-display text-[19px] font-bold tracking-tight text-ink">Weboria</span>
    </a>
    <span
      class="flex size-[76px] items-center justify-center rounded-full bg-primary text-surface"
      aria-hidden="true"
    >
      <ng-icon name="lucideCheck" size="38" />
    </span>
    <div class="flex flex-col items-center gap-2.5 text-center">
      <h1 class="font-display text-[32px] font-extrabold tracking-tight lg:text-[44px]">
        Votre site est en ligne
      </h1>
      @if (checklist(); as list) {
        <a
          [href]="list.url"
          target="_blank"
          rel="noopener"
          class="flex items-center gap-2 rounded-full border border-field-border bg-surface px-[18px] py-2.5 text-base font-semibold text-primary hover:text-primary-dark"
        >
          <ng-icon name="lucideGlobe" size="16" aria-hidden="true" />
          {{ list.host }}
          <ng-icon name="lucideExternalLink" size="14" aria-hidden="true" />
          <span class="sr-only">(nouvel onglet)</span>
        </a>
      }
    </div>

    <section
      class="w-full max-w-[640px] rounded-card border border-line bg-surface px-5 py-2.5"
      aria-label="Mise en ligne"
    >
      @if (checklist(); as list) {
        <p class="sr-only" aria-live="polite">{{ summary() }}</p>
        <ul>
          @for (check of list.checks; track check.key) {
            <li class="flex items-center gap-3 py-2.5">
              @if (check.done) {
                <span
                  class="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-surface"
                  aria-hidden="true"
                >
                  <ng-icon name="lucideCheck" size="14" />
                </span>
                <span class="flex-1 text-[15px] text-ink">{{ labels[check.key] }}</span>
                <span class="text-right text-[13px] text-faint">{{
                  check.key === 'legal' && check.detail ? check.detail : 'Terminé'
                }}</span>
              } @else {
                <span
                  class="size-6 shrink-0 rounded-full border-[3px] border-line"
                  [class.animate-spin]="checking()"
                  [class.border-t-primary]="checking()"
                  aria-hidden="true"
                ></span>
                <span class="flex-1 text-[15px] text-muted">{{ labels[check.key] }}</span>
                <span class="text-[13px] text-faint">{{
                  check.detail ?? (checking() ? 'En cours' : 'À vérifier')
                }}</span>
              }
            </li>
          }
        </ul>
      } @else if (error()) {
        <p class="py-3 text-sm text-danger-ink">{{ error() }}</p>
      } @else {
        <p class="flex items-center gap-2 py-3 text-sm text-muted">
          <ng-icon name="lucideLoaderCircle" size="16" class="animate-spin" aria-hidden="true" />
          Vérification de votre site…
        </p>
      }
    </section>

    <div class="grid w-full max-w-[900px] gap-3.5 sm:grid-cols-3">
      @for (item of next; track item.link) {
        <a
          [routerLink]="item.link"
          class="flex flex-col gap-2.5 rounded-card border border-line bg-surface p-5 text-ink hover:border-field-border"
        >
          <vt-icon-tile [icon]="item.icon" size="lg" />
          <span class="text-[15px] font-semibold">{{ item.title }}</span>
          <span class="text-[13px] leading-[1.45] text-muted">{{ item.text }}</span>
        </a>
      }
    </div>
    <a vtButton size="lg" routerLink="/">Aller à mon tableau de bord</a>
  `,
})
export class SuccessPage {
  private readonly store = inject(OnboardingStore);
  private readonly auth = inject(AuthStore);

  protected readonly labels = CHECK_LABELS;
  protected readonly next = NEXT;
  protected readonly checklist = signal<LaunchChecklistResponse | null>(null);
  protected readonly error = signal<string | null>(null);
  private readonly retries = signal(0);
  protected readonly checking = computed(
    () =>
      this.retries() < MAX_RETRIES &&
      !!this.checklist()?.checks.some((check) => !check.done && !check.detail),
  );
  /** Annoncé à chaque vérification, sans relire toute la liste. */
  protected readonly summary = computed(() => {
    const checks = this.checklist()?.checks ?? [];
    return `${checks.filter((check) => check.done).length} vérifications sur ${checks.length} terminées.`;
  });
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      if (this.timer) clearTimeout(this.timer);
    });
    void this.load();
  }

  private async load(): Promise<void> {
    const siteId = this.store.launchedSiteId() ?? this.auth.activeSite()?.id;
    if (!siteId) return;
    try {
      this.checklist.set(await this.store.checklist(siteId));
      this.error.set(null);
    } catch {
      this.error.set('Impossible de vérifier votre site pour le moment.');
    }
    if (this.checking()) {
      this.retries.update((count) => count + 1);
      this.timer = setTimeout(() => void this.load(), RETRY_DELAY_MS);
    }
  }
}
