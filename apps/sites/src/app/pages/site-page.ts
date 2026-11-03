import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute, type CanMatchFn, RouterLink, type UrlSegment } from '@angular/router';
import {
  findSection,
  hasContent,
  sectionRoute,
  sectionsOfPage,
  type SitePage as Page,
  visiblePages,
} from '@weboria/site-schema';
import { Seo } from '../core/seo';
import { FORM_CONFIG, type RenderedSite, SITE } from '../core/site';
import { SectionList } from './section-list';

/** Page affichée d'un site multipage (droit de la formule, au moins une section activée). */
function pageOf(site: RenderedSite, slug: string | undefined): Page | undefined {
  return visiblePages(site.content, site.multiPage === true).find((page) => page.slug === slug);
}

/** La route `:slug` ne correspond qu'aux pages affichées ; les autres tombent sur la 404. */
export const isSitePage: CanMatchFn = (_route, segments: UrlSegment[]) =>
  segments.length === 1 && !!pageOf(inject(SITE), segments[0]?.path);

/**
 * Page d'un site multipage (Pro, Premium) : fil d'Ariane, titre de la page, puis ses sections
 * dans l'ordre du contenu. Une page qui n'est plus affichée (formule, sections désactivées)
 * est redirigée vers l'accueil par le serveur (301).
 */
@Component({
  selector: 'vs-site-page',
  imports: [RouterLink, SectionList],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="border-b border-line bg-background">
      <div class="mx-auto flex max-w-6xl flex-col gap-3 px-5 py-10 sm:px-8 lg:py-14">
        <nav aria-label="Fil d’Ariane">
          <ol class="flex flex-wrap items-center gap-2 text-sm text-muted">
            <li>
              <a routerLink="/" class="-my-3 inline-block py-3 hover:text-ink hover:underline"
                >Accueil</a
              >
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" class="font-medium text-ink-2">{{ page.title }}</li>
          </ol>
        </nav>
        <h1
          class="font-display text-[34px] leading-[1.08] font-bold tracking-[-0.02em] text-ink sm:text-5xl"
        >
          {{ page.title }}
        </h1>
        <p class="max-w-2xl text-[17px] leading-relaxed text-muted">{{ page.description }}</p>
      </div>
    </div>
    <div class="contents" [class.single-section-page]="titleRepeated">
      <vs-section-list [sections]="sections" />
    </div>
    @if (contact; as target) {
      <!-- Page sans formulaire : appel à l'action vers le contact (page d'arrivée depuis Google). -->
      <div class="border-t border-line bg-background">
        <div
          class="mx-auto flex max-w-6xl flex-col items-start gap-5 px-5 py-12 sm:flex-row sm:items-center sm:justify-between sm:px-8"
        >
          <p class="font-display text-2xl font-bold tracking-[-0.02em] text-ink">
            Un projet ? Parlons-en.
          </p>
          <a
            [routerLink]="target.route"
            [fragment]="target.fragment"
            class="style-button inline-flex h-[54px] items-center justify-center rounded-tile bg-accent px-6 text-base font-semibold text-ink hover:bg-accent-hover"
            >{{ target.label }}</a
          >
        </div>
      </div>
    }
  `,
})
export class SitePage {
  private readonly site = inject(SITE);
  protected readonly page = pageOf(
    this.site,
    inject(ActivatedRoute).snapshot.paramMap.get('slug') ?? undefined,
  ) as Page;
  protected readonly sections = sectionsOfPage(this.site.content, this.page, true).filter(
    hasContent,
  );

  /** Une seule section, du même titre que la page : son titre n'est gardé que pour l'accessibilité. */
  protected readonly titleRepeated =
    this.sections.length === 1 &&
    // Sections dont le titre porte `section-title` (masquable sans casser leur mise en page).
    ['services', 'gallery', 'reviews', 'area'].includes(this.sections[0].type) &&
    'title' in this.sections[0] &&
    this.sections[0].title === this.page.title;
  /** Lien vers le contact, si le formulaire n'est pas sur cette page. */
  protected readonly contact = contactTarget(this.site, this.page);

  constructor() {
    const seo = inject(Seo);
    const error = inject(FORM_CONFIG).submission ? 'Erreur : ' : '';
    const path = `/${this.page.slug}`;
    seo.apply({
      title: `${error}${this.page.title} - ${this.site.content.business.name}`,
      description: this.page.description,
      path,
    });
    seo.addBreadcrumb({ title: this.page.title, path });
  }
}

function contactTarget(
  site: RenderedSite,
  page: Page,
): { route: string; fragment: string; label: string } | null {
  const contact = findSection(site.content, 'contact');
  if (!contact || page.sections.includes(contact.id)) return null;
  const hero = findSection(site.content, 'hero');
  return {
    route: `/${sectionRoute(site.content, contact.id, true)}`,
    fragment: contact.id,
    label: hero?.primaryCta ?? 'Nous contacter',
  };
}
