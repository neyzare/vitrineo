import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute, type CanMatchFn, RouterLink, type UrlSegment } from '@angular/router';
import {
  type CityPage,
  cityPagePath,
  findSection,
  hasContent,
  sectionRoute,
  visibleCityPages,
} from '@weboria/site-schema';
import { telHref } from '../core/format';
import { Seo } from '../core/seo';
import { FORM_CONFIG, type RenderedSite, SITE } from '../core/site';
import { SectionList } from './section-list';

function cityPageOf(site: RenderedSite, slug: string | undefined): CityPage | undefined {
  return visibleCityPages(site.content, site.cityPages === true).find((page) => page.slug === slug);
}

/** La route `ville/:slug` ne correspond qu'aux pages servies ; les autres tombent sur la 404. */
export const isCityPage: CanMatchFn = (_route, segments: UrlSegment[]) =>
  segments.length === 2 && !!cityPageOf(inject(SITE), segments[1]?.path);

/**
 * Page par ville (Premium, référencement local) : titre et introduction propres à la ville,
 * puis les services et les avis du site, un appel à l'action et les autres villes desservies
 * (maillage interne).
 */
@Component({
  selector: 'vs-city-page',
  imports: [RouterLink, SectionList],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="on-dark band bg-(--band-bg)">
      <div class="mx-auto flex max-w-6xl flex-col gap-5 px-5 py-14 sm:px-8 lg:py-20">
        <nav aria-label="Fil d’Ariane">
          <ol class="flex flex-wrap items-center gap-2 text-sm text-(--band-muted)">
            <li>
              <a routerLink="/" class="-my-3 inline-block py-3 hover:underline">Accueil</a>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" class="font-medium text-(--band-ink)">{{ page.city }}</li>
          </ol>
        </nav>
        <h1
          class="max-w-4xl font-display text-[34px] leading-[1.08] font-bold tracking-[-0.02em] text-balance text-(--band-ink) sm:text-5xl"
        >
          {{ page.title }}
        </h1>
        <div class="flex max-w-3xl flex-col gap-4 text-[17px] leading-relaxed text-(--band-muted)">
          @for (paragraph of paragraphs; track $index) {
            <p>{{ paragraph }}</p>
          }
        </div>
        <div class="flex flex-col gap-3 pt-2 sm:flex-row">
          @if (contact; as target) {
            <a
              [routerLink]="target.route"
              [fragment]="target.fragment"
              class="style-button inline-flex h-[54px] items-center justify-center rounded-tile bg-accent px-6 text-base font-semibold text-ink hover:bg-accent-hover"
              >{{ target.label }}</a
            >
          }
          <a
            [href]="tel"
            class="style-button inline-flex h-[54px] items-center justify-center rounded-tile border border-(--band-line) px-6 text-base font-semibold text-(--band-ink) hover:bg-(--band-hover)"
            >Appeler le {{ phone }}</a
          >
        </div>
      </div>
    </div>

    <vs-section-list [sections]="sections" />

    @if (others.length) {
      <nav class="border-t border-line bg-background" aria-labelledby="autres-villes">
        <div class="mx-auto flex max-w-6xl flex-col gap-4 px-5 py-12 sm:px-8">
          <h2 id="autres-villes" class="font-display text-xl font-bold text-ink">
            Nous intervenons aussi à
          </h2>
          <ul class="flex flex-wrap gap-2">
            @for (other of others; track other.slug) {
              <li>
                <a
                  [routerLink]="'/' + path(other)"
                  class="inline-flex min-h-11 items-center rounded-full border border-line bg-surface px-4 text-sm font-medium text-ink-2 hover:text-ink"
                  >{{ other.city }}</a
                >
              </li>
            }
          </ul>
        </div>
      </nav>
    }
  `,
})
export class CityPageView {
  private readonly site = inject(SITE);
  protected readonly page = cityPageOf(
    this.site,
    inject(ActivatedRoute).snapshot.paramMap.get('slug') ?? undefined,
  ) as CityPage;
  protected readonly paragraphs = this.page.intro.split(/\n\s*\n/).filter(Boolean);
  protected readonly phone = this.site.content.business.phone;
  protected readonly tel = telHref(this.phone);
  /** Services et avis du site (le contenu commun), jamais l'en-tête ni le formulaire. */
  protected readonly sections = this.site.content.sections.filter(
    (section) =>
      section.enabled &&
      (section.type === 'services' || section.type === 'reviews') &&
      hasContent(section),
  );
  protected readonly others = visibleCityPages(this.site.content, true).filter(
    (other) => other.slug !== this.page.slug,
  );
  protected readonly contact = contactTarget(this.site);

  constructor() {
    const seo = inject(Seo);
    const error = inject(FORM_CONFIG).submission ? 'Erreur : ' : '';
    const path = `/${cityPagePath(this.page)}`;
    seo.apply({
      title: `${error}${this.page.seo.title}`,
      description: this.page.seo.description,
      path,
    });
    seo.addBreadcrumb({ title: this.page.city, path });
  }

  protected path(page: CityPage): string {
    return cityPagePath(page);
  }
}

function contactTarget(
  site: RenderedSite,
): { route: string; fragment: string; label: string } | null {
  const contact = findSection(site.content, 'contact');
  if (!contact) return null;
  return {
    route: `/${sectionRoute(site.content, contact.id, site.multiPage === true)}`,
    fragment: contact.id,
    label: findSection(site.content, 'hero')?.primaryCta ?? 'Nous contacter',
  };
}
