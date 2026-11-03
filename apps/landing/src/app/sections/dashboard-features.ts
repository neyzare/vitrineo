import { ChangeDetectionStrategy, Component } from '@angular/core';
import { Badge, IconTile, type IconTileTone, type WeboriaIconName } from '@weboria/ui';
import { SectionHeading } from './section-heading';

const CHART = [56, 77, 49, 84, 98, 63, 42, 91, 105, 81, 112, 126, 87, 119];

const FEATURES: readonly {
  title: string;
  text: string;
  icon: WeboriaIconName;
  tone: IconTileTone;
  /** Réservé à la formule Pro et plus (`hasFeature`). */
  pro?: boolean;
}[] = [
  {
    title: 'Suivi des demandes',
    text: 'Chaque devis, appel ou message arrive dans votre espace, avec son statut et vos relances.',
    icon: 'lucideUsers',
    tone: 'blue',
    pro: true,
  },
  {
    title: 'Statistiques sans cookies',
    text: 'Visites et sources sans bandeau de consentement à gérer ; vos recherches Google avec la formule Pro.',
    icon: 'lucideChartLine',
    tone: 'violet',
  },
  {
    title: 'Rapport mensuel IA',
    text: 'Chaque mois, un bilan clair et des actions concrètes pour avoir plus de clients.',
    icon: 'lucideSparkles',
    tone: 'amber-soft',
    pro: true,
  },
  {
    title: 'Maintenance incluse',
    text: 'Mises à jour, sauvegardes, sécurité et mentions légales : on s’occupe de tout.',
    icon: 'lucideShieldCheck',
    tone: 'primary-soft',
  },
];

/** Le tableau de bord (maquette Main) : aperçu des chiffres et quatre fonctionnalités. */
@Component({
  selector: 'vl-dashboard-features',
  imports: [Badge, IconTile, SectionHeading],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block bg-surface' },
  template: `
    <section
      id="fonctionnalites"
      class="mx-auto flex w-full max-w-[1248px] flex-col items-center gap-12 px-6 py-16 lg:py-24"
      aria-labelledby="fonctionnalites-title"
    >
      <vl-section-heading
        headingId="fonctionnalites-title"
        title="Plus qu’un site : un tableau de bord qui vous montre vos clients"
        subtitle="Savoir combien de clients votre site vous apporte, enfin."
      />
      <div class="flex w-full flex-col gap-12 lg:flex-row lg:items-center lg:gap-16">
        <div
          class="flex w-full shrink-0 flex-col gap-4 rounded-[18px] border border-line bg-surface p-6 shadow-overlay lg:w-[560px]"
          aria-hidden="true"
        >
          <div class="grid grid-cols-3 gap-3">
            @for (kpi of kpis; track kpi.label) {
              <span class="flex flex-col gap-1 rounded-tile bg-background p-3.5">
                <span class="text-xs text-muted">{{ kpi.label }}</span>
                <span
                  class="font-display text-[22px] font-extrabold tracking-[-0.02em] whitespace-nowrap sm:text-[26px]"
                  [class]="kpi.color"
                  >{{ kpi.value }}</span
                >
              </span>
            }
          </div>
          <div class="flex h-[130px] items-end justify-between">
            @for (bar of chart; track $index; let i = $index) {
              <span
                class="w-[5%] max-w-6 rounded-[4px]"
                [class.bg-kpi-bar]="i < 11"
                [class.bg-primary]="i >= 11"
                [style.height.px]="bar"
              ></span>
            }
          </div>
          <div class="flex flex-col gap-1 rounded-tile bg-primary-dark p-3.5">
            <span class="text-xs font-semibold text-mint">Conseil du mois</span>
            <span class="text-sm leading-[1.45] text-surface"
              >31 personnes ont cherché « dépannage urgent ». Ajoutez une section dédiée.</span
            >
          </div>
        </div>
        <ul class="grid flex-1 gap-x-8 gap-y-9 sm:grid-cols-2">
          @for (feature of features; track feature.title) {
            <li class="flex flex-col gap-3">
              <vt-icon-tile [icon]="feature.icon" [tone]="feature.tone" size="lg" />
              <h3
                class="flex flex-wrap items-center gap-2 font-display text-xl leading-[normal] font-bold tracking-[-0.02em]"
              >
                {{ feature.title }}
                @if (feature.pro) {
                  <vt-badge tone="green" class="font-sans tracking-normal">Formule Pro</vt-badge>
                }
              </h3>
              <p class="text-[15px] leading-[1.55] text-muted">{{ feature.text }}</p>
            </li>
          }
        </ul>
      </div>
    </section>
  `,
})
export class DashboardFeatures {
  protected readonly chart = CHART;
  protected readonly features = FEATURES;
  protected readonly kpis = [
    { label: 'Demandes', value: '14', color: 'text-primary' },
    { label: 'Appels', value: '23', color: 'text-badge-blue-ink' },
    { label: 'Visites', value: '1\u00a0284', color: 'text-badge-violet-ink' },
  ];
}
