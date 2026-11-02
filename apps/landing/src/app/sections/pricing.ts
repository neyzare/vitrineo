import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { NgIcon } from '@ng-icons/core';
import {
  PLAN_DETAILS,
  PLAN_IDS,
  PLAN_MONTHLY_PRICE_CENTS,
  type PlanId,
} from '@vitrio/shared-types';
import { Badge, Button } from '@vitrio/ui';
import { LandingLinks } from '../core/links';
import { SectionHeading } from './section-heading';

interface Highlight {
  text: string;
  /** Pas encore disponible dans le produit : annoncé « Bientôt », jamais promis. */
  soon?: boolean;
}

/**
 * Les quatre points de chaque formule sur la landing (maquette Main). Une fonctionnalité qui
 * n'existe pas encore dans le produit est marquée `soon`.
 */
export const HIGHLIGHTS: Readonly<Record<PlanId, readonly Highlight[]>> = {
  essentiel: [
    { text: 'Site adapté à votre métier' },
    { text: 'Hébergement, SSL, sauvegardes' },
    { text: 'Maintenance et mises à jour' },
    { text: 'Statistiques de base' },
  ],
  pro: [
    { text: 'Tout Essentiel' },
    { text: 'Suivi des prospects et mini-CRM' },
    { text: 'Rapport mensuel et conseils IA' },
    { text: 'Alertes SMS pour les urgences' },
  ],
  premium: [
    { text: 'Tout Pro' },
    { text: '2 modifications par mois faites pour vous' },
    { text: 'Éditeur avancé : sections et pages' },
    { text: 'Pages par ville (référencement local)', soon: true },
    { text: 'Prise de rendez-vous en ligne', soon: true },
  ],
};

/** Formule « Sur devis » : hors abonnement Stripe, négociée par e-mail. */
export const QUOTE_HIGHLIGHTS: readonly string[] = [
  'Tout Premium',
  'Plusieurs sites ou établissements',
  'Interlocuteur dédié',
  'Développements sur mesure',
];

/** Tarifs (maquette Main) : prix et accroches repris des formules réelles (`PLAN_DETAILS`). */
@Component({
  selector: 'vl-pricing',
  imports: [NgIcon, Badge, Button, SectionHeading],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block bg-background' },
  template: `
    <section
      id="tarifs"
      class="mx-auto flex w-full max-w-[1248px] flex-col items-center gap-12 px-6 py-16 lg:py-24"
      aria-labelledby="tarifs-title"
    >
      <vl-section-heading
        headingId="tarifs-title"
        title="Un prix clair, sans surprise"
        subtitle="Site sécurisé et nom de domaine inclus dans toutes les formules."
      />
      <ul class="grid w-full gap-5 lg:grid-cols-3">
        @for (plan of plans; track plan) {
          <li
            class="flex flex-col gap-[18px] rounded-card bg-surface p-[30px]"
            [class]="plan === 'pro' ? 'border-2 border-primary' : 'border border-line'"
          >
            <div class="flex items-center justify-between gap-3">
              <h3 class="font-display text-[22px] leading-[normal] font-bold tracking-[-0.02em]">
                {{ details[plan].label }}
              </h3>
              @if (plan === 'pro') {
                <vt-badge tone="green">Recommandé</vt-badge>
              }
            </div>
            <p class="text-[15px] leading-normal text-muted">{{ details[plan].tagline }}</p>
            <p class="flex items-end gap-1.5">
              <span
                class="font-display text-[50px] leading-none font-extrabold tracking-[-0.02em]"
                >{{ price(plan) }}</span
              >
              <span class="pb-[7px] text-sm text-muted">€ HT par mois</span>
            </p>
            <a vtButton [variant]="plan === 'pro' ? 'primary' : 'secondary'" [href]="links.signup"
              >Commencer avec {{ details[plan].label }}</a
            >
            <ul class="flex flex-col gap-3">
              @for (item of highlights[plan]; track item.text) {
                <li class="flex items-start gap-2.5 text-sm leading-[1.4] text-ink-2">
                  <span
                    class="mt-px flex size-[18px] shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary"
                    aria-hidden="true"
                  >
                    <ng-icon name="lucideCheck" size="11" strokeWidth="3" />
                  </span>
                  <span>
                    {{ item.text }}
                    @if (item.soon) {
                      <vt-badge class="ml-1 align-middle">Bientôt</vt-badge>
                    }
                  </span>
                </li>
              }
            </ul>
          </li>
        }
        @if (quoteEmail) {
          <li
            class="flex flex-col gap-[18px] rounded-card border border-line bg-surface p-[30px] lg:col-span-3 lg:flex-row lg:items-center lg:gap-10"
          >
            <div class="flex flex-col gap-2 lg:w-[300px] lg:shrink-0">
              <h3 class="font-display text-[22px] leading-[normal] font-bold tracking-[-0.02em]">
                Sur mesure
              </h3>
              <p class="text-[15px] leading-normal text-muted">
                Plusieurs sites, une enseigne, des besoins particuliers.
              </p>
            </div>
            <ul class="grid flex-1 gap-3 sm:grid-cols-2">
              @for (item of quoteHighlights; track item) {
                <li class="flex items-start gap-2.5 text-sm leading-[1.4] text-ink-2">
                  <span
                    class="mt-px flex size-[18px] shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary"
                    aria-hidden="true"
                  >
                    <ng-icon name="lucideCheck" size="11" strokeWidth="3" />
                  </span>
                  <span>{{ item }}</span>
                </li>
              }
            </ul>
            <a vtButton variant="secondary" class="lg:shrink-0" [href]="'mailto:' + quoteEmail"
              >Demander un devis</a
            >
          </li>
        }
      </ul>
    </section>
  `,
})
export class Pricing {
  protected readonly links = inject(LandingLinks);
  protected readonly plans = PLAN_IDS;
  protected readonly details = PLAN_DETAILS;
  protected readonly highlights = HIGHLIGHTS;
  protected readonly quoteHighlights = QUOTE_HIGHLIGHTS;
  protected readonly quoteEmail = this.links.content.quoteEmail;

  protected price(plan: PlanId): string {
    return String(PLAN_MONTHLY_PRICE_CENTS[plan] / 100);
  }
}
