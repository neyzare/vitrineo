import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import {
  modelPlan,
  SITE_MODELS,
  TRADE_CATEGORIES,
  type TradeCategory,
  tradeDefinition,
} from '@weboria/site-schema';
import { PLAN_DETAILS, PLAN_MONTHLY_PRICE_CENTS, type PlanId } from '@weboria/shared-types';
import { LANDING_ENV } from '../core/landing-env';
import { Seo } from '../core/seo';

/** Badge de formule de chaque carte (couleurs du design system). */
const PLAN_BADGES: Readonly<Record<PlanId, string>> = {
  essentiel: 'bg-badge-green text-badge-green-ink',
  pro: 'bg-badge-blue text-badge-blue-ink',
  premium: 'bg-badge-amber text-badge-amber-ink',
};

/**
 * Modèles de sites (étape 21) : galerie, aperçu sur un site d'exemple, et « Utiliser ce
 * modèle » vers l'inscription (`?modele=<id>`). Page pré-rendue sans JavaScript : le filtre par
 * métier est fait de boutons radio et de CSS.
 */
@Component({
  selector: 'vl-models-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block bg-background' },
  styles: `
    /* Filtre sans JavaScript : un bouton radio par catégorie, juste avant les étiquettes et la
       liste ; les cartes d'une autre catégorie sont masquées (data-categories). */
    #modeles-batiment:checked ~ ul > li:not([data-categories~='batiment']) {
      display: none;
    }
    #modeles-beaute:checked ~ ul > li:not([data-categories~='beaute']) {
      display: none;
    }
    #modeles-sante:checked ~ ul > li:not([data-categories~='sante']) {
      display: none;
    }
    #modeles-sport:checked ~ ul > li:not([data-categories~='sport']) {
      display: none;
    }
    #modeles-commerce:checked ~ ul > li:not([data-categories~='commerce']) {
      display: none;
    }
    #modeles-restauration:checked ~ ul > li:not([data-categories~='restauration']) {
      display: none;
    }
    #modeles-services:checked ~ ul > li:not([data-categories~='services']) {
      display: none;
    }
    #modeles-tous:checked ~ div label[for='modeles-tous'],
    #modeles-batiment:checked ~ div label[for='modeles-batiment'],
    #modeles-beaute:checked ~ div label[for='modeles-beaute'],
    #modeles-sante:checked ~ div label[for='modeles-sante'],
    #modeles-sport:checked ~ div label[for='modeles-sport'],
    #modeles-commerce:checked ~ div label[for='modeles-commerce'],
    #modeles-restauration:checked ~ div label[for='modeles-restauration'],
    #modeles-services:checked ~ div label[for='modeles-services'] {
      background: var(--color-ink);
      border-color: var(--color-ink);
      color: var(--color-surface);
    }
    #modeles-tous:focus-visible ~ div label[for='modeles-tous'],
    #modeles-batiment:focus-visible ~ div label[for='modeles-batiment'],
    #modeles-beaute:focus-visible ~ div label[for='modeles-beaute'],
    #modeles-sante:focus-visible ~ div label[for='modeles-sante'],
    #modeles-sport:focus-visible ~ div label[for='modeles-sport'],
    #modeles-commerce:focus-visible ~ div label[for='modeles-commerce'],
    #modeles-restauration:focus-visible ~ div label[for='modeles-restauration'],
    #modeles-services:focus-visible ~ div label[for='modeles-services'] {
      outline: 2px solid var(--color-primary);
      outline-offset: 2px;
    }
  `,
  template: `
    <section
      class="mx-auto flex w-full max-w-[1248px] flex-col gap-10 px-6 py-16 lg:py-24"
      aria-labelledby="modeles-titre"
    >
      <!-- Titre principal de la page (h1), centré comme les titres de section de l'accueil. -->
      <div class="mx-auto flex max-w-[760px] flex-col items-center gap-3.5 text-center">
        <h1
          id="modeles-titre"
          class="font-display text-[34px] leading-[1.1] font-bold tracking-[-0.02em] text-ink sm:text-[44px] lg:text-[52px] lg:leading-[1.05]"
        >
          Des modèles pour démarrer
        </h1>
        <p class="text-base leading-[1.55] text-muted sm:text-lg">
          Neuf identités, trois par formule : choisissez celle qui vous ressemble, l’IA rédige vos
          textes. C’est facultatif, sans modèle l’IA compose votre site selon votre activité.
        </p>
      </div>
      <div class="flex flex-col gap-8">
        <!-- Boutons radio frères des étiquettes et de la liste (sélecteur ~ du filtre). -->
        <input
          type="radio"
          name="metier"
          id="modeles-tous"
          class="sr-only"
          checked
          aria-label="Tous les métiers"
        />
        @for (category of categories; track category.id) {
          <input
            type="radio"
            name="metier"
            [id]="'modeles-' + category.id"
            class="sr-only"
            [attr.aria-label]="category.label"
          />
        }
        <div class="flex flex-wrap justify-center gap-2" aria-hidden="true">
          <label for="modeles-tous" [class]="chip">Tous les métiers</label>
          @for (category of categories; track category.id) {
            <label [for]="'modeles-' + category.id" [class]="chip">{{ category.label }}</label>
          }
        </div>
        <ul class="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          @for (model of models; track model.id) {
            <li
              [attr.data-categories]="model.categories"
              class="relative flex flex-col overflow-hidden rounded-card border border-line bg-surface"
            >
              <span
                class="absolute top-3 left-3 rounded-full px-3 py-1 text-xs font-semibold"
                [class]="model.planBadge"
                >Formule {{ model.plan }}</span
              >
              <img
                [src]="'/modeles/' + model.id + '.jpg'"
                [alt]="'Aperçu du modèle ' + model.name"
                width="1280"
                height="800"
                loading="lazy"
                decoding="async"
                class="aspect-[16/10] w-full border-b border-line object-cover object-top"
              />
              <div class="flex flex-1 flex-col gap-3 p-6">
                <div class="flex items-center justify-between gap-3">
                  <h2 class="font-display text-2xl font-bold tracking-[-0.02em]">
                    {{ model.name }}
                  </h2>
                  <span class="text-[13px] font-semibold whitespace-nowrap text-muted"
                    >dès {{ model.price }} HT/mois</span
                  >
                </div>
                <p class="text-[15px] leading-[1.55] text-muted">{{ model.description }}</p>
                <p class="text-[13px] text-ink-2">
                  <span class="font-semibold">Conseillé pour :</span> {{ model.trades }}
                </p>
                <div class="mt-auto flex flex-col gap-2 pt-2 sm:flex-row">
                  <a
                    [href]="model.siteUrl"
                    class="inline-flex h-11 flex-1 items-center justify-center rounded-tile border border-field-border bg-surface px-4 text-sm font-semibold text-ink hover:bg-background"
                    >Voir le modèle<span class="sr-only"> {{ model.name }}</span></a
                  >
                  <a
                    [href]="model.useUrl"
                    class="inline-flex h-11 flex-1 items-center justify-center rounded-tile bg-primary px-4 text-sm font-semibold text-surface hover:bg-primary-dark"
                    >Utiliser ce modèle<span class="sr-only"> {{ model.name }}</span></a
                  >
                </div>
              </div>
            </li>
          }
        </ul>
      </div>
    </section>
  `,
})
export class ModelsPage {
  private readonly env = inject(LANDING_ENV);

  protected readonly chip =
    'inline-flex min-h-11 cursor-pointer items-center rounded-full border border-field-border bg-surface px-4 text-sm font-semibold text-ink-2';

  /** Catégories qui ont au moins un modèle conseillé. */
  protected readonly categories = TRADE_CATEGORIES.filter((category) =>
    SITE_MODELS.some((model) =>
      model.trades.some((trade) => tradeDefinition(trade).category === category.id),
    ),
  );

  protected readonly models = SITE_MODELS.map((model) => {
    const categories = new Set<TradeCategory>(
      model.trades.map((trade) => tradeDefinition(trade).category),
    );
    return {
      id: model.id,
      name: model.name,
      description: model.description,
      plan: PLAN_DETAILS[modelPlan(model)].label,
      planBadge: PLAN_BADGES[modelPlan(model)],
      price: `${PLAN_MONTHLY_PRICE_CENTS[modelPlan(model)] / 100} €`,
      trades: model.trades.map((trade) => tradeDefinition(trade).label).join(', '),
      categories: [...categories].join(' '),
      siteUrl: modelSiteUrl(this.env.sitesUrl, model.id),
      useUrl: `${this.env.appUrl}/creer-mon-site?modele=${model.id}`,
    };
  });

  constructor() {
    inject(Seo).apply({
      title: 'Modèles de sites pour indépendants - Weboria',
      description:
        'Des modèles de sites vitrines pour artisans, commerçants et professions libérales : choisissez une mise en page, l’IA rédige vos textes.',
      path: '/modeles/',
    });
  }
}

/** Site d'exemple d'un modèle : `modele-<id>.` devant l'hôte des sites (port compris en local). */
export function modelSiteUrl(sitesUrl: string, id: string): string {
  const url = new URL(sitesUrl);
  url.hostname = `modele-${id}.${url.hostname}`;
  return url.origin;
}
