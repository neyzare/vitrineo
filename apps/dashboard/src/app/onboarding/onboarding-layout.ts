import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
} from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NgIcon } from '@ng-icons/core';
import { filter, map, skip } from 'rxjs';
import { cn } from '@weboria/ui';
import { ONBOARDING_PATHS, ONBOARDING_STEP_LABELS, OnboardingStore } from './onboarding-store';

/**
 * Cadre de l'inscription (maquettes Onb1 à Onb5) : logo, étapes, état de l'enregistrement.
 * Chaque étape affiche son pied de page (`vt-onboarding-footer`).
 */
@Component({
  selector: 'vt-onboarding-layout',
  imports: [RouterOutlet, RouterLink, NgIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-h-dvh flex-col bg-background' },
  template: `
    <header class="flex items-center gap-4 border-b border-line bg-surface px-5 py-4 lg:px-10">
      <a routerLink="/" class="flex items-center gap-2.5" aria-label="Weboria, tableau de bord">
        <span
          class="flex size-[30px] items-center justify-center rounded-control bg-primary font-display text-[17px] font-extrabold text-surface"
          aria-hidden="true"
          >V</span
        >
        <span class="font-display text-[19px] font-bold tracking-tight text-ink">Weboria</span>
      </a>
      <span class="flex-1"></span>
      <nav aria-label="Étapes" class="flex items-center gap-2.5">
        <ol class="flex items-center gap-2.5">
          @for (label of labels; track label; let index = $index) {
            <li
              class="flex items-center gap-2.5"
              [attr.aria-current]="index + 1 === current() ? 'step' : null"
            >
              @if (index > 0) {
                <!-- Trait entre deux étapes : décoratif, dans l'étape pour que la liste en compte 5. -->
                <span
                  aria-hidden="true"
                  class="hidden h-0.5 w-7 rounded-full sm:block"
                  [class]="index < current() ? 'bg-primary' : 'bg-field-border'"
                ></span>
              }
              <span [class]="circleClass(index + 1)">
                @if (index + 1 < current()) {
                  <ng-icon name="lucideCheck" size="14" aria-hidden="true" />
                  <span class="sr-only">Terminé :</span>
                } @else {
                  {{ index + 1 }}
                }
              </span>
              <span [class]="labelClass(index + 1)" class="-ml-0.5">{{ label }}</span>
            </li>
          }
        </ol>
      </nav>
      <span class="flex-1"></span>
      <span
        class="hidden items-center gap-1.5 text-[13px] lg:flex"
        [class]="store.saveStatus() === 'error' ? 'text-error' : 'text-faint'"
        aria-live="polite"
      >
        @switch (store.saveStatus()) {
          @case ('saving') {
            <ng-icon name="lucideLoaderCircle" size="14" class="animate-spin" aria-hidden="true" />
            Enregistrement…
          }
          @case ('error') {
            <ng-icon name="lucideTriangleAlert" size="14" aria-hidden="true" />
            Non enregistré
          }
          @default {
            <ng-icon name="lucideCheck" size="14" class="text-primary" aria-hidden="true" />
            Enregistré automatiquement
          }
        }
      </span>
    </header>
    <main class="flex flex-1 flex-col">
      <router-outlet />
    </main>
  `,
})
export class OnboardingLayout {
  protected readonly store = inject(OnboardingStore);
  private readonly router = inject(Router);
  protected readonly labels = ONBOARDING_STEP_LABELS;

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );

  constructor() {
    // Étape suivante ou précédente : le focus va sur son titre (sinon il reste sur un bouton
    // disparu et le lecteur d'écran n'annonce rien). Pas à l'arrivée sur la page.
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const injector = inject(Injector);
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        skip(1),
        takeUntilDestroyed(),
      )
      .subscribe(() =>
        afterNextRender(() => host.querySelector<HTMLElement>('main h1')?.focus(), { injector }),
      );
  }

  /** Étape affichée (1 à 5), d'après l'adresse. */
  protected readonly current = computed(() => {
    const path = this.url().split(/[/?#]/).filter(Boolean)[1] ?? '';
    const index = (ONBOARDING_PATHS as readonly string[]).indexOf(path);
    return index + 1 || 1;
  });

  protected circleClass(step: number): string {
    const current = this.current();
    return cn(
      'flex size-[26px] items-center justify-center rounded-full text-xs font-bold',
      step < current && 'bg-primary text-surface',
      step === current && 'bg-ink text-surface',
      step > current && 'border border-field-border bg-surface text-faint',
    );
  }

  protected labelClass(step: number): string {
    const current = this.current();
    return cn(
      'text-[13px]',
      // Masqué à l'écran sur mobile, jamais pour le lecteur d'écran.
      step === current ? 'font-semibold text-ink' : 'sr-only font-medium md:not-sr-only',
      step < current ? 'text-ink' : step > current ? 'text-faint' : '',
    );
  }
}
