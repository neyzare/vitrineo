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
import {
  CITY_PAGES_MAX,
  type CityPage,
  citySlug,
  defaultCityPage,
  suggestedCities,
} from '@weboria/site-schema';
import { hasFeature, PLAN_DETAILS, planFor } from '@weboria/shared-types';
import { Button, Card, Chip, Field, Textarea, TextInput } from '@weboria/ui';
import { injectFocusLater } from '../core/focus';
import { SiteContext } from '../core/site/site-context';
import { apiErrorMessage } from '../core/http-errors';
import { SiteEditorApi } from './site-editor-api';
import { SiteEditorStore } from './site-editor-store';

/** Interrogation de l'état d'une rédaction : toutes les 3 s, 3 minutes au plus. */
const POLL_INTERVAL_MS = 3_000;
const POLL_TIMEOUT_MS = 180_000;

/**
 * Pages par ville (Premium, référencement local) : choix des communes, rédaction par l'IA,
 * relecture et modification des textes. Les pages rédigées sont versées dans le brouillon,
 * publié comme le reste du site.
 */
@Component({
  selector: 'vt-city-pages-card',
  imports: [NgIcon, RouterLink, Button, Card, Chip, Field, Textarea, TextInput],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <vt-card title="Pages par ville" class="gap-3">
      <p class="text-xs leading-relaxed text-muted">
        Une page par commune desservie, pour apparaître dans les recherches « métier + ville » sur
        Google. Chaque page a son propre texte, rédigé pour la ville.
      </p>

      @if (!allowed()) {
        <p class="rounded-tile bg-background px-3.5 py-3 text-[13px] text-ink-2">
          Disponible avec la formule {{ requiredPlan }}.
          <a routerLink="/abonnement" class="font-semibold text-primary hover:text-primary-dark"
            >Voir les formules</a
          >
        </p>
      } @else {
        <p class="text-[13px] font-semibold text-ink-2">{{ pages().length }} / {{ max }} pages</p>

        @for (page of pages(); track page.slug; let i = $index) {
          <details class="group rounded-control border border-line-soft">
            <summary
              class="flex min-h-11 cursor-pointer items-center justify-between gap-2 px-3 text-sm font-semibold"
            >
              {{ page.city }}
              <span class="text-xs font-normal text-muted">/ville/{{ page.slug }}</span>
            </summary>
            <div class="flex flex-col gap-2.5 border-t border-line-soft p-3">
              <vt-field
                label="Titre"
                [controlId]="'city-' + i + '-title'"
                [error]="error(i, 'title')"
              >
                <input
                  vtInput
                  maxlength="90"
                  [id]="'city-' + i + '-title'"
                  [value]="page.title"
                  (input)="patch(i, { title: value($event) })"
                />
              </vt-field>
              <vt-field
                label="Introduction"
                hint="Deux paragraphes séparés par une ligne vide."
                [controlId]="'city-' + i + '-intro'"
                [error]="error(i, 'intro')"
              >
                <textarea
                  vtTextarea
                  rows="7"
                  maxlength="900"
                  [id]="'city-' + i + '-intro'"
                  [value]="page.intro"
                  (input)="patch(i, { intro: value($event) })"
                ></textarea>
              </vt-field>
              <vt-field
                label="Titre (Google)"
                [controlId]="'city-' + i + '-seo-title'"
                [error]="error(i, 'seo.title')"
              >
                <input
                  vtInput
                  maxlength="70"
                  [id]="'city-' + i + '-seo-title'"
                  [value]="page.seo.title"
                  (input)="patchSeo(i, { title: value($event) })"
                />
              </vt-field>
              <vt-field
                label="Description (Google)"
                [controlId]="'city-' + i + '-seo-description'"
                [error]="error(i, 'seo.description')"
              >
                <input
                  vtInput
                  maxlength="170"
                  [id]="'city-' + i + '-seo-description'"
                  [value]="page.seo.description"
                  (input)="patchSeo(i, { description: value($event) })"
                />
              </vt-field>
              <button
                vtButton
                variant="ghost"
                size="sm"
                class="h-11 self-start lg:h-[34px]"
                (click)="remove(i)"
              >
                <ng-icon name="lucideTrash2" size="14" aria-hidden="true" />Supprimer la page
                {{ page.city }}
              </button>
            </div>
          </details>
        }

        @if (pages().length < max) {
          <fieldset
            class="flex flex-col gap-2.5 rounded-control border border-line-soft p-3"
            data-add-cities
          >
            <legend class="px-1 text-[13px] font-semibold">Ajouter des villes</legend>
            @if (suggestions().length) {
              <div class="flex flex-wrap gap-2" role="group" aria-label="Villes de votre zone">
                @for (city of suggestions(); track city) {
                  <button vtChip [selected]="isSelected(city)" (click)="toggle(city)">
                    {{ city }}
                  </button>
                }
              </div>
            }
            <div class="flex gap-2">
              <input
                vtInput
                #other
                maxlength="60"
                aria-label="Autre ville"
                placeholder="Autre ville"
                (keydown.enter)="addOther(other)"
              />
              <button vtButton variant="secondary" size="sm" class="h-11" (click)="addOther(other)">
                Ajouter
              </button>
            </div>
            @if (others().length) {
              <div class="flex flex-wrap gap-2" role="group" aria-label="Autres villes choisies">
                @for (city of others(); track city) {
                  <button vtChip [selected]="true" (click)="toggle(city)">{{ city }}</button>
                }
              </div>
            }
            <button
              vtButton
              size="sm"
              class="h-11 lg:h-[36px]"
              [attr.aria-disabled]="!canWrite() || null"
              (click)="write()"
            >
              @if (writing()) {
                <ng-icon
                  name="lucideLoaderCircle"
                  size="14"
                  class="animate-spin"
                  aria-hidden="true"
                />
                Rédaction en cours…
              } @else {
                <ng-icon name="lucideSparkles" size="14" aria-hidden="true" />
                {{ writeLabel() }}
              }
            </button>
            @if (remaining() !== null) {
              <p class="text-xs text-muted">Rédactions restantes aujourd’hui : {{ remaining() }}</p>
            }
          </fieldset>
        }

        <div aria-live="polite" class="contents">
          @if (message(); as text) {
            <p
              class="rounded-field px-3.5 py-2.5 text-[13px] font-medium"
              [class]="
                failed() ? 'bg-danger-soft text-danger-ink' : 'bg-primary-soft text-primary-dark'
              "
            >
              {{ text }}
            </p>
          }
          @if (failed() && lastCities().length) {
            <button vtButton variant="secondary" size="sm" class="self-start" (click)="simple()">
              Créer des pages simples à compléter
            </button>
          }
        </div>
      }
    </vt-card>
  `,
})
export class CityPagesCard {
  private readonly store = inject(SiteEditorStore);
  private readonly api = inject(SiteEditorApi);
  private readonly focusLater = injectFocusLater();
  private readonly siteContext = inject(SiteContext);
  private readonly destroyed = signal(false);

  protected readonly max = CITY_PAGES_MAX;
  protected readonly requiredPlan = PLAN_DETAILS[planFor('cityPages')].label;
  protected readonly allowed = computed(() =>
    hasFeature(this.siteContext.layout.value()?.plan ?? null, 'cityPages'),
  );
  protected readonly pages = computed(() => this.store.draft()?.content.cityPages ?? []);
  private readonly taken = computed(() => new Set(this.pages().map((page) => page.slug)));
  /** Communes de la zone d'intervention qui n'ont pas encore de page. */
  protected readonly suggestions = computed(() => {
    const content = this.store.draft()?.content;
    return content
      ? suggestedCities(content).filter((city) => !this.taken().has(citySlug(city) ?? ''))
      : [];
  });
  protected readonly selected = signal<string[]>([]);
  protected readonly others = computed(() =>
    this.selected().filter((city) => !this.suggestions().includes(city)),
  );
  protected readonly writing = signal(false);
  protected readonly failed = signal(false);
  protected readonly message = signal<string | null>(null);
  protected readonly remaining = signal<number | null>(null);
  protected readonly lastCities = signal<string[]>([]);
  protected readonly canWrite = computed(
    () =>
      !this.writing() &&
      this.selected().length > 0 &&
      this.pages().length + this.selected().length <= CITY_PAGES_MAX,
  );

  protected readonly writeLabel = computed(() => {
    const count = this.selected().length;
    return count === 0 ? 'Rédiger les pages' : `Rédiger ${count} page${count > 1 ? 's' : ''}`;
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.destroyed.set(true));
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement | HTMLTextAreaElement).value;
  }

  protected error(index: number, field: string): string | undefined {
    return this.store.issues()[`cityPages.${index}.${field}`];
  }

  protected isSelected(city: string): boolean {
    return this.selected().includes(city);
  }

  protected toggle(city: string): void {
    this.selected.update((list) =>
      list.includes(city) ? list.filter((item) => item !== city) : [...list, city],
    );
  }

  protected addOther(input: HTMLInputElement): void {
    const city = input.value.trim();
    const slug = citySlug(city);
    if (!slug) return;
    if (!this.taken().has(slug) && !this.selected().some((item) => citySlug(item) === slug)) {
      this.selected.update((list) => [...list, city]);
    }
    input.value = '';
  }

  protected patch(index: number, change: Partial<CityPage>): void {
    this.update((pages) => pages.map((page, i) => (i === index ? { ...page, ...change } : page)));
  }

  protected patchSeo(index: number, change: Partial<CityPage['seo']>): void {
    this.update((pages) =>
      pages.map((page, i) => (i === index ? { ...page, seo: { ...page.seo, ...change } } : page)),
    );
  }

  protected remove(index: number): void {
    this.update((pages) => pages.filter((_page, i) => i !== index));
    // Le bouton disparaît avec la page : le focus va sur l'ajout de villes.
    this.focusLater('[data-add-cities] button, [data-add-cities] input');
  }

  /** Rédaction par l'IA, suivie jusqu'au résultat ; les pages rejoignent le brouillon. */
  protected async write(): Promise<void> {
    const siteId = this.store.siteId();
    if (!this.canWrite() || !siteId) return;
    const cities = this.selected();
    this.writing.set(true);
    this.failed.set(false);
    this.lastCities.set(cities);
    this.message.set('Rédaction de vos pages en cours, environ une minute…');
    try {
      let state = await this.api.requestCityPages(siteId, cities);
      const until = Date.now() + POLL_TIMEOUT_MS;
      while ((state.status === 'QUEUED' || state.status === 'RUNNING') && Date.now() < until) {
        await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
        if (this.destroyed()) return;
        state = await this.api.cityPagesGeneration(siteId, state.id);
      }
      this.remaining.set(state.remainingToday);
      if (state.status === 'SUCCEEDED' && state.pages?.length) {
        this.addPages(state.pages);
        this.selected.set([]);
        this.message.set(
          `${state.pages.length} page(s) rédigée(s) : relisez-les, puis publiez vos modifications.`,
        );
      } else {
        this.failed.set(true);
        this.message.set(
          'La rédaction automatique n’a pas abouti. Réessayez plus tard, ou créez des pages simples à compléter.',
        );
      }
    } catch (error: unknown) {
      this.failed.set(true);
      this.message.set(apiErrorMessage(error, 'La rédaction n’a pas pu démarrer. Réessayez.'));
    } finally {
      this.writing.set(false);
    }
  }

  /** Sans IA : pages simples, à personnaliser (une page trop générique aide peu sur Google). */
  protected simple(): void {
    const content = this.store.draft()?.content;
    const trade = this.store.server()?.trade;
    if (!content || !trade) return;
    const pages = this.lastCities().flatMap((city) => defaultCityPage(content, trade, city) ?? []);
    this.addPages(pages);
    this.selected.set([]);
    this.failed.set(false);
    this.message.set('Pages créées : personnalisez leur introduction avant de publier.');
  }

  /** Ajoute (ou remplace, même ville) des pages, dans la limite de la formule. */
  private addPages(added: readonly CityPage[]): void {
    this.update((pages) => {
      const bySlug = new Map(pages.map((page) => [page.slug, page]));
      for (const page of added) bySlug.set(page.slug, page);
      return [...bySlug.values()].slice(0, CITY_PAGES_MAX);
    });
  }

  private update(change: (pages: CityPage[]) => CityPage[]): void {
    this.store.updateContent((content) => ({
      ...content,
      cityPages: change([...(content.cityPages ?? [])]),
    }));
  }
}
