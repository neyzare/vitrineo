import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { NgIcon } from '@ng-icons/core';
import { Badge, Button } from '@weboria/ui';
import { LandingLinks } from '../core/links';

const REQUEST_BARS = [13, 22, 18, 26, 22, 31, 35, 29, 40, 44];

/**
 * Héros (maquette Main) : promesse, appels à l'action, garanties, et illustration d'un site
 * client avec ses demandes (décorative, masquée sous 1024 px).
 */
@Component({
  selector: 'vl-hero',
  imports: [NgIcon, Badge, Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block bg-surface' },
  template: `
    <section
      class="mx-auto flex w-full max-w-[1248px] items-center gap-10 px-6 pt-8 pb-16 lg:pt-12 lg:pb-[88px]"
      aria-labelledby="hero-title"
    >
      <div class="flex flex-1 flex-col gap-[26px]">
        <vt-badge tone="green" class="self-start px-3 py-[5px] text-[13px]"
          >Pour les artisans, commerçants et indépendants</vt-badge
        >
        <h1
          id="hero-title"
          class="font-display text-[40px] leading-[1.05] font-extrabold tracking-[-0.035em] text-ink sm:text-[52px] lg:text-[64px] lg:leading-[1.02]"
        >
          Votre site pro en ligne en 10 minutes. On s’occupe de tout le reste.
        </h1>
        <p class="max-w-[560px] text-lg leading-[1.55] text-muted lg:text-xl">
          Choisissez votre métier, l’IA rédige vos textes, vous choisissez votre nom de domaine.
          Hébergement et maintenance inclus, et le suivi de vos demandes de clients avec la formule
          Pro.
        </p>
        <div class="flex flex-col gap-3 sm:flex-row">
          <a vtButton size="lg" [href]="links.signup">{{ links.ctaLabel }}</a>
          @if (links.content.links.examples; as examples) {
            <a vtButton size="lg" variant="secondary" [href]="examples">Voir des exemples</a>
          } @else {
            <a vtButton size="lg" variant="secondary" href="#tarifs">Voir les tarifs</a>
          }
        </div>
        <ul class="flex flex-wrap gap-x-[22px] gap-y-2">
          @for (item of guarantees; track item) {
            <li class="flex items-center gap-2 text-sm font-medium text-ink-2">
              <ng-icon name="lucideCheck" size="16" strokeWidth="3" class="text-primary" />
              {{ item }}
            </li>
          }
        </ul>
      </div>

      <div class="relative hidden h-[520px] w-[580px] shrink-0 lg:block" aria-hidden="true">
        <span
          class="absolute top-[30px] left-[90px] size-[460px] rounded-full bg-primary-soft"
        ></span>

        <div
          class="absolute top-[50px] left-0 flex w-[440px] flex-col overflow-hidden rounded-block border border-line bg-surface shadow-overlay"
        >
          <div class="flex items-center gap-1.5 bg-browser-bar px-3 py-[9px]">
            <span class="size-2 rounded-full bg-browser-red"></span>
            <span class="size-2 rounded-full bg-browser-yellow"></span>
            <span class="size-2 rounded-full bg-browser-green"></span>
            <span class="flex-1 rounded-[6px] bg-surface px-2.5 py-1 text-[11px] text-faint"
              >plomberie-martin.fr</span
            >
          </div>
          <div class="flex flex-col gap-2.5 bg-site-hero px-6 py-7">
            <span
              class="self-start rounded-full bg-mint px-[9px] py-[3px] text-[10px] font-semibold text-mint-ink"
              >Intervention en 1 h</span
            >
            <span
              class="font-display text-2xl leading-[1.15] font-bold tracking-[-0.02em] text-surface"
              >Votre plombier de confiance, 7 jours sur 7</span
            >
            <span class="flex gap-2">
              <span
                class="inline-flex h-7 items-center rounded-control bg-accent px-3 text-[11px] font-semibold text-ink"
                >Devis gratuit</span
              >
              <span
                class="inline-flex h-7 items-center rounded-control border border-hero-outline px-3 text-[11px] font-semibold text-surface"
                >Appeler</span
              >
            </span>
          </div>
          <div class="flex gap-2.5 p-4">
            @for (card of [1, 2, 3]; track card) {
              <span class="flex flex-1 flex-col gap-1.5">
                <span class="h-14 rounded-control bg-line-soft"></span>
                <span class="h-1.5 w-[70%] rounded-[3px] bg-line"></span>
              </span>
            }
          </div>
        </div>

        <div
          class="absolute top-[250px] left-[270px] flex w-[300px] flex-col gap-3 rounded-block border border-line bg-surface p-[18px] shadow-overlay"
        >
          <div class="flex items-center justify-between">
            <span class="text-xs font-medium text-muted">Ce mois-ci</span>
            <vt-badge tone="green">↑ 27 %</vt-badge>
          </div>
          <div class="flex items-end gap-2">
            <span class="font-display text-[38px] leading-none font-extrabold tracking-[-0.02em]"
              >14</span
            >
            <span class="pb-1 text-xs text-muted">demandes de clients</span>
          </div>
          <div class="flex h-11 items-end gap-1">
            @for (bar of bars; track $index; let last = $last) {
              <span
                class="flex-1 rounded-[3px]"
                [class.bg-kpi-bar]="!last"
                [class.bg-primary]="last"
                [style.height.px]="bar"
              ></span>
            }
          </div>
          <div class="flex items-center gap-2.5 rounded-field bg-background p-2.5">
            <span
              class="flex size-7 shrink-0 items-center justify-center rounded-full bg-status-quote text-[11px] font-bold text-surface"
              >SL</span
            >
            <span class="flex flex-1 flex-col">
              <span class="text-xs font-semibold">Sophie Lambert</span>
              <span class="text-[11px] text-muted">Fuite sous l’évier</span>
            </span>
            <span
              class="inline-flex h-[26px] items-center rounded-control bg-primary px-2 text-[11px] font-semibold text-surface"
              >Appeler</span
            >
          </div>
        </div>

        <div
          class="absolute top-0 left-[250px] flex items-center gap-2.5 rounded-tile bg-ink px-3.5 py-2.5 shadow-overlay"
        >
          <span
            class="flex size-7 shrink-0 items-center justify-center rounded-control bg-accent text-ink"
          >
            <ng-icon name="lucideBell" size="15" />
          </span>
          <span class="flex flex-col">
            <span class="text-xs font-semibold text-surface">Nouvelle demande de devis</span>
            <span class="text-[11px] text-neutral">Karim B., chauffe-eau, il y a 2 min</span>
          </span>
        </div>
      </div>
    </section>
  `,
})
export class Hero {
  protected readonly links = inject(LandingLinks);
  protected readonly guarantees = [
    'Site sécurisé (HTTPS)',
    'Nom de domaine inclus',
    'Statistiques sans cookies',
  ];
  protected readonly bars = REQUEST_BARS;
}
