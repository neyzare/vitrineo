import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Avatar, Badge } from '@weboria/ui';

/**
 * Gabarit des pages d'authentification (maquette Connexion) : formulaire à gauche, panneau
 * vert à droite avec un aperçu des demandes (masqué sous 1024 px).
 */
@Component({
  selector: 'vt-auth-layout',
  imports: [RouterLink, Avatar, Badge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-h-dvh bg-background' },
  template: `
    <div class="flex flex-1 flex-col bg-surface px-6 py-8 sm:px-12 lg:px-20 lg:py-10">
      <a
        routerLink="/connexion"
        class="flex w-fit items-center gap-2.5"
        aria-label="Weboria, accueil"
      >
        <span
          class="flex size-8 items-center justify-center rounded-nav bg-primary font-display text-lg font-extrabold tracking-[-0.02em] text-surface"
          aria-hidden="true"
          >V</span
        >
        <span class="font-display text-xl font-bold tracking-[-0.02em] text-ink" aria-hidden="true"
          >Weboria</span
        >
      </a>
      <main class="flex w-full max-w-[420px] flex-1 flex-col justify-center gap-[22px] py-10">
        <div class="flex flex-col gap-2">
          <h1
            class="font-display text-[30px] font-bold leading-normal tracking-[-0.02em] text-ink sm:text-4xl"
          >
            {{ heading() }}
          </h1>
          <p class="text-base text-muted">{{ subheading() }}</p>
        </div>
        <ng-content />
      </main>
      <p class="text-xs text-faint">Connexion sécurisée. Vos données sont hébergées en France.</p>
    </div>

    <aside
      class="hidden w-[620px] shrink-0 flex-col justify-center gap-7 bg-site-hero p-16 lg:flex"
      aria-hidden="true"
    >
      <p class="font-display text-[34px] leading-[1.15] font-bold tracking-[-0.02em] text-surface">
        Pendant que vous étiez sur un chantier, votre site a travaillé.
      </p>
      <div class="flex flex-col gap-3 rounded-block bg-surface p-5 shadow-overlay">
        <div class="flex items-center justify-between">
          <span class="text-sm font-semibold text-ink">Depuis hier</span>
          <vt-badge tone="red">3 nouvelles demandes</vt-badge>
        </div>
        @for (lead of preview; track lead.name) {
          <div class="flex items-center gap-2.5 rounded-field bg-background p-2.5">
            <vt-avatar [name]="lead.name" size="sm" [color]="lead.color" />
            <span class="flex flex-1 flex-col gap-px">
              <span class="text-[13px] font-semibold text-ink">{{ lead.name }}</span>
              <span class="text-xs text-muted">{{ lead.subject }}</span>
            </span>
            <span class="text-xs text-faint">{{ lead.time }}</span>
          </div>
        }
      </div>
    </aside>
  `,
})
export class AuthLayout {
  readonly heading = input.required<string>();
  readonly subheading = input.required<string>();

  protected readonly preview = [
    {
      name: 'Sophie Lambert',
      subject: 'Fuite sous l’évier',
      time: '18:42',
      color: 'bg-status-quote',
    },
    { name: 'Karim Benali', subject: 'Chauffe-eau 200 L', time: '9:15', color: 'bg-status-new' },
    {
      name: 'Agence Riviera',
      subject: 'Contrat d’entretien',
      time: '11:03',
      color: 'bg-avatar-amber',
    },
  ];
}
