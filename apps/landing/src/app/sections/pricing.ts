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

/** Les quatre points de chaque formule sur la landing (maquette Main). */
const HIGHLIGHTS: Readonly<Record<PlanId, readonly string[]>> = {
  essentiel: [
    'Site adapté à votre métier',
    'Hébergement, SSL, sauvegardes',
    'Maintenance et mises à jour',
    'Statistiques de base',
  ],
  pro: [
    'Tout Essentiel',
    'Suivi des prospects et mini-CRM',
    'Rapport mensuel et conseils IA',
    'Alertes SMS et e-mail pro',
  ],
  premium: [
    'Tout Pro',
    'Pages par ville (référencement local)',
    'Prise de rendez-vous en ligne',
    '2 modifications par mois faites pour vous',
  ],
};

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
        subtitle="Sans engagement. Nom de domaine inclus dans toutes les formules."
      />
      <ul class="grid w-full gap-5 lg:grid-cols-3">
        @for (plan of plans; track plan) {
          <li
            class="flex flex-col gap-[18px] rounded-card bg-surface p-[30px]"
            [class]="plan === 'pro' ? 'border-2 border-primary' : 'border border-line'"
          >
            <div class="flex items-center justify-between gap-3">
              <h3 class="font-display text-[22px] font-bold tracking-[-0.02em]">
                {{ details[plan].label }}
              </h3>
              @if (plan === 'pro') {
                <vt-badge tone="green">Le plus choisi</vt-badge>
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
              @for (item of highlights[plan]; track item) {
                <li class="flex items-start gap-2.5 text-sm leading-[1.4] text-ink-2">
                  <span
                    class="mt-px flex size-[18px] shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary"
                    aria-hidden="true"
                  >
                    <ng-icon name="lucideCheck" size="11" strokeWidth="3" />
                  </span>
                  {{ item }}
                </li>
              }
            </ul>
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

  protected price(plan: PlanId): string {
    return String(PLAN_MONTHLY_PRICE_CENTS[plan] / 100);
  }
}
