import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { NgIcon } from '@ng-icons/core';
import type {
  AdvancedAudience,
  CityShare,
  PageViews,
  SearchConsoleStatus,
  SearchQueryRow,
} from '@weboria/shared-types';
import { Badge, Button, Card, IconTile, ProgressBar } from '@weboria/ui';
import { formatFixed, formatInteger, formatPlaces, formatRate } from './visibility-format';

/** « Pages les plus vues ». */
@Component({
  selector: 'vt-pages-card',
  imports: [Card, ProgressBar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <vt-card class="h-full gap-1" title="Pages les plus vues">
      @for (page of pages(); track page.path) {
        <div class="flex items-center gap-3 border-b border-line-soft py-2.5">
          <span class="flex min-w-0 flex-1 flex-col gap-0.5">
            <span class="truncate text-[13px] font-semibold text-ink">{{ page.label }}</span>
            <span class="truncate text-xs text-faint">{{ page.path }}</span>
          </span>
          <vt-progress-bar
            class="w-[90px] shrink-0 sm:w-[140px]"
            tone="violet"
            [value]="page.views"
            [max]="max()"
            [aria-label]="page.label + ' : ' + integer(page.views) + ' pages vues'"
          />
          <span class="w-[50px] shrink-0 text-right text-[13px] font-semibold text-ink">{{
            integer(page.views)
          }}</span>
        </div>
      } @empty {
        <p class="pt-2 text-sm text-muted">Pas encore de pages vues sur cette période.</p>
      }
    </vt-card>
  `,
})
export class PagesCard {
  readonly pages = input.required<readonly PageViews[]>();
  protected readonly max = computed(() => Math.max(1, ...this.pages().map((page) => page.views)));
  protected readonly integer = formatInteger;
}

/** « Où sont vos visiteurs » : communes estimées par le CDN, sans donnée personnelle. */
@Component({
  selector: 'vt-cities-card',
  imports: [Card, ProgressBar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <vt-card
      class="h-full"
      title="Où sont vos visiteurs"
      subtitle="Estimation par commune, sans donnée personnelle"
    >
      @for (city of cities(); track city.city) {
        <div class="flex flex-col gap-1.5">
          <div class="flex justify-between gap-3 text-[13px]">
            <span class="truncate text-ink-2">{{ city.city ?? 'Autres communes' }}</span>
            <span class="font-semibold text-ink">{{ city.share }} %</span>
          </div>
          <vt-progress-bar
            [tone]="city.city ? 'green' : 'neutral'"
            [value]="city.share"
            [max]="scale()"
            [aria-label]="(city.city ?? 'Autres communes') + ' : ' + city.share + ' % des visites'"
          />
        </div>
      } @empty {
        <p class="text-sm text-muted">
          Les communes de vos visiteurs apparaîtront avec les prochaines visites.
        </p>
      }
    </vt-card>
  `,
})
export class CitiesCard {
  readonly cities = input.required<readonly CityShare[]>();
  /** La première commune occupe presque toute la largeur (maquette). */
  protected readonly scale = computed(
    () => Math.max(1, ...this.cities().map((city) => city.share)) / 0.95,
  );
}

/**
 * « Analyse avancée » : visiteurs ayant accepté la mesure avancée dans le bandeau du site
 * (visiteurs récurrents, rebond, pages de sortie), entonnoir de contact et campagnes.
 */
@Component({
  selector: 'vt-advanced-card',
  imports: [Card, ProgressBar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <vt-card
      title="Analyse avancée"
      subtitle="Visiteurs ayant accepté la mesure dans le bandeau de votre site"
    >
      <dl class="grid grid-cols-2 gap-3 sm:grid-cols-4">
        @for (tile of tiles(); track tile.label) {
          <div class="flex flex-col gap-1 rounded-tile bg-background p-3.5">
            <dt class="text-xs font-semibold text-faint">{{ tile.label }}</dt>
            <dd class="font-display text-xl font-bold text-ink">{{ tile.value }}</dd>
          </div>
        }
      </dl>

      <div class="mt-5 grid gap-6 lg:grid-cols-3">
        <section class="flex flex-col gap-2.5" aria-labelledby="entonnoir">
          <h3 id="entonnoir" class="text-[13px] font-semibold text-ink">Du passage au contact</h3>
          @for (step of funnel(); track step.label) {
            <div class="flex flex-col gap-1.5">
              <div class="flex justify-between gap-3 text-[13px]">
                <span class="text-ink-2">{{ step.label }}</span>
                <span class="font-semibold text-ink">{{ integer(step.value) }}</span>
              </div>
              <vt-progress-bar
                tone="green"
                [value]="step.value"
                [max]="funnelMax()"
                [aria-label]="step.label + ' : ' + integer(step.value)"
              />
            </div>
          }
        </section>
        <section class="flex flex-col gap-2" aria-labelledby="campagnes">
          <h3 id="campagnes" class="text-[13px] font-semibold text-ink">Campagnes</h3>
          @for (row of advanced().campaigns; track row.campaign) {
            <p class="flex justify-between gap-3 text-[13px]">
              <span class="truncate text-ink-2">{{ row.campaign }}</span>
              <span class="font-semibold text-ink">{{ integer(row.visits) }}</span>
            </p>
          } @empty {
            <p class="text-sm text-muted">
              Ajoutez utm_campaign à vos liens (publicité, réseaux, e-mails) pour les suivre ici.
            </p>
          }
        </section>
        <section class="flex flex-col gap-2" aria-labelledby="sorties">
          <h3 id="sorties" class="text-[13px] font-semibold text-ink">Pages de sortie</h3>
          @for (page of advanced().exitPages; track page.path) {
            <p class="flex justify-between gap-3 text-[13px]">
              <span class="truncate text-ink-2">{{ page.label }}</span>
              <span class="font-semibold text-ink">{{ integer(page.views) }}</span>
            </p>
          } @empty {
            <p class="text-sm text-muted">Pas encore de visite suivie sur cette période.</p>
          }
        </section>
      </div>
    </vt-card>
  `,
})
export class AdvancedCard {
  readonly advanced = input.required<AdvancedAudience>();
  protected readonly integer = formatInteger;
  protected readonly tiles = computed(() => {
    const data = this.advanced();
    const percent = (value: number | null) => (value === null ? '-' : `${value} %`);
    return [
      { label: 'Visiteurs', value: formatInteger(data.visitors.value) },
      { label: 'Visiteurs revenus', value: percent(data.returningRate) },
      { label: 'Visites d’une page', value: percent(data.bounceRate) },
      { label: 'Accord au bandeau', value: percent(data.consentRate) },
    ];
  });
  protected readonly funnel = computed(() => {
    const { visits, formStarts, formSubmits } = this.advanced().funnel;
    return [
      { label: 'Visites', value: visits },
      { label: 'Formulaire commencé', value: formStarts },
      { label: 'Demande envoyée', value: formSubmits },
    ];
  });
  protected readonly funnelMax = computed(() =>
    Math.max(1, ...this.funnel().map((step) => step.value)),
  );
}

/** Nombre de recherches visibles avant « Tout voir ». */
const SEARCHES_PREVIEW = 6;

/** « Recherches Google qui mènent à votre site » (Search Console). */
@Component({
  selector: 'vt-searches-table',
  imports: [Badge, Button, Card],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <vt-card
      class="gap-0.5"
      title="Recherches Google qui mènent à votre site"
      subtitle="Données Google Search Console, mises à jour chaque jour"
    >
      @if (searches().length > preview) {
        <button
          cardActions
          vtButton
          variant="secondary"
          size="sm"
          [attr.aria-expanded]="expanded()"
          (click)="expanded.set(!expanded())"
        >
          {{ expanded() ? 'Réduire' : 'Tout voir' }}
        </button>
      }
      <!-- Sur mobile, Taux et Position sont masqués : l'évolution reste visible. -->
      <div
        class="-mx-5 overflow-x-auto px-5"
        tabindex="0"
        role="region"
        aria-label="Recherches Google (tableau)"
      >
        <table class="w-full min-w-[320px] text-left text-[13px] sm:min-w-[560px]">
          <caption class="sr-only">
            Recherches Google qui mènent à votre site
          </caption>
          <thead>
            <tr class="text-xs font-semibold text-faint">
              <th scope="col" class="pt-3.5 pb-2 font-semibold">Recherche</th>
              <th scope="col" class="w-[92px] pt-3.5 pb-2 text-right font-semibold sm:w-[100px]">
                Apparitions
              </th>
              <th scope="col" class="w-[56px] pt-3.5 pb-2 text-right font-semibold sm:w-[80px]">
                Clics
              </th>
              <th scope="col" class="w-[80px] pt-3.5 pb-2 text-right font-semibold max-sm:hidden">
                Taux
              </th>
              <th scope="col" class="w-[80px] pt-3.5 pb-2 text-right font-semibold max-sm:hidden">
                Position
              </th>
              <th scope="col" class="w-[96px] pt-3.5 pb-2 text-right font-semibold">Évolution</th>
            </tr>
          </thead>
          <tbody>
            @for (search of visible(); track search.query) {
              <tr class="border-b border-line-soft">
                <td class="py-[11px] pr-3 font-medium text-ink">{{ search.query }}</td>
                <td class="py-[11px] text-right text-ink-2">{{ integer(search.impressions) }}</td>
                <td class="py-[11px] text-right font-semibold text-ink">
                  {{ integer(search.clicks) }}
                </td>
                <td class="py-[11px] text-right text-ink-2 max-sm:hidden">
                  {{ rate(search.ctr) }}
                </td>
                <td class="py-[11px] text-right text-ink-2 max-sm:hidden">
                  {{ fixed(search.position) }}
                </td>
                <td class="py-[11px] text-right">
                  @if (!comparable()) {
                    <span class="text-faint" title="Pas de données sur la période précédente"
                      >-</span
                    >
                  } @else if (search.positionChange === null) {
                    <vt-badge tone="blue">Nouvelle</vt-badge>
                  } @else if (search.positionChange === 0) {
                    <vt-badge>Stable</vt-badge>
                  } @else {
                    <vt-badge [tone]="search.positionChange > 0 ? 'green' : 'red'">
                      {{ search.positionChange > 0 ? '↑' : '↓' }}
                      {{ places(search.positionChange) }}
                    </vt-badge>
                  }
                </td>
              </tr>
            } @empty {
              <tr>
                <td colspan="6" class="py-4 text-sm text-muted">
                  Aucune recherche sur cette période.
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
      @if (account()) {
        <div class="flex flex-wrap items-center justify-between gap-2 pt-3 text-xs text-faint">
          <span>Compte Google relié : {{ account() }}</span>
          @if (canDisconnect()) {
            <button
              vtButton
              variant="ghost"
              size="sm"
              [attr.aria-disabled]="busy() || null"
              (click)="!busy() && disconnect.emit()"
            >
              Déconnecter Search Console
            </button>
          }
        </div>
      }
    </vt-card>
  `,
})
export class SearchesTable {
  readonly searches = input.required<readonly SearchQueryRow[]>();
  /** La période précédente a des données : l'évolution a un sens. */
  readonly comparable = input(true);
  readonly account = input<string | null>(null);
  readonly canDisconnect = input(false);
  readonly busy = input(false);
  readonly disconnect = output<void>();

  protected readonly preview = SEARCHES_PREVIEW;
  protected readonly expanded = signal(false);
  protected readonly visible = computed(() =>
    this.expanded() ? this.searches() : this.searches().slice(0, SEARCHES_PREVIEW),
  );

  protected readonly integer = formatInteger;
  protected readonly fixed = formatFixed;
  protected readonly rate = formatRate;
  protected readonly places = formatPlaces;
}

interface ConnectText {
  title: string;
  body: string;
  action: string | null;
}

/**
 * Connexion à Google Search Console, à la place des chiffres Google tant qu'elle manque ou
 * qu'elle est en erreur. Seul le propriétaire du site peut la faire.
 */
@Component({
  selector: 'vt-search-console-card',
  imports: [NgIcon, Button, IconTile],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class:
      'flex flex-col gap-4 rounded-card border border-line bg-surface p-5 sm:flex-row sm:items-center',
  },
  template: `
    <vt-icon-tile icon="lucideSearch" tone="blue" />
    <div class="flex flex-1 flex-col gap-1">
      <h2 class="text-[15px] font-semibold text-ink">{{ text().title }}</h2>
      <p class="text-[13px] leading-normal text-muted">{{ text().body }}</p>
      @if (error()) {
        <p class="text-[13px] font-medium text-danger-ink" role="alert">{{ error() }}</p>
      }
    </div>
    @if (text().action) {
      @if (canConnect()) {
        <button
          vtButton
          class="shrink-0"
          [attr.aria-disabled]="busy() || null"
          (click)="!busy() && connect.emit()"
        >
          <ng-icon name="lucideExternalLink" size="16" aria-hidden="true" />{{ text().action }}
        </button>
      } @else {
        <p class="shrink-0 text-[13px] text-muted sm:max-w-[200px]">
          Seul le propriétaire du site peut relier Search Console.
        </p>
      }
    }
  `,
})
export class SearchConsoleCard {
  readonly status = input.required<SearchConsoleStatus>();
  readonly canConnect = input(false);
  readonly busy = input(false);
  readonly error = input<string | null>(null);
  readonly connect = output<void>();

  protected readonly text = computed<ConnectText>(() => {
    switch (this.status().state) {
      case 'UNAVAILABLE':
        return {
          title: 'Données Google bientôt disponibles',
          body: 'La connexion à Google Search Console n’est pas encore activée. Vos visites, pages et communes sont déjà mesurées.',
          action: null,
        };
      case 'PROPERTY_NOT_FOUND':
        return {
          title: 'Votre domaine n’est pas encore dans Search Console',
          body: 'Ajoutez votre domaine dans Google Search Console avec le même compte Google, validez-le, puis réessayez.',
          action: 'Réessayer',
        };
      case 'ACCESS_REVOKED':
        return {
          title: 'L’accès à Search Console a été retiré',
          body: 'Google ne nous transmet plus vos recherches. Reconnectez votre compte pour reprendre le suivi.',
          action: 'Reconnecter',
        };
      case 'CONNECTED':
      case 'SYNC_FAILED':
        return {
          title: 'Search Console est relié',
          body: 'Vos premières recherches Google arrivent sous 24 à 48 heures, le temps que Google les consolide.',
          action: null,
        };
      default:
        return {
          title: 'Voyez comment Google affiche votre site',
          body: 'Reliez Google Search Console pour suivre vos apparitions, vos clics et votre position sur les recherches de vos clients.',
          action: 'Connecter Google Search Console',
        };
    }
  });
}
