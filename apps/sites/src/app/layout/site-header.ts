import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { type IsActiveMatchOptions, RouterLink, RouterLinkActive } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import { enabledSections, pageOfSection, type Section } from '@vitrio/site-schema';
import { telHref } from '../core/format';
import { SITE } from '../core/site';

const NAV_LABELS: Partial<Record<Section['type'], string>> = {
  services: 'Services',
  gallery: 'Réalisations',
  reviews: 'Avis',
  area: 'Zone d’intervention',
  contact: 'Contact',
};

/**
 * En-tête (maquette AppMonSite) : nom, liens vers les sections, bouton d'appel toujours
 * visible (barre collante). Sur mobile, les liens des sections passent sur une ligne
 * défilante sous la barre : aucun JavaScript.
 */
@Component({
  selector: 'vs-site-header',
  imports: [RouterLink, RouterLinkActive, NgIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents', role: 'banner' },
  template: `
    <div class="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur">
      <div class="mx-auto flex h-16 max-w-6xl items-center gap-5 px-5 sm:px-8 lg:h-[72px]">
        <a
          routerLink="/"
          class="line-clamp-2 flex min-h-11 min-w-0 items-center font-display text-base leading-tight font-bold text-ink sm:text-lg lg:text-xl"
        >
          @if (logo; as logo) {
            <!-- Logo : le nom de l'entreprise devient son texte alternatif (lien d'accueil). -->
            <img
              [src]="logo.url"
              [alt]="site.content.business.name"
              [width]="logo.width"
              [height]="logo.height"
              class="h-10 w-auto max-w-40 object-contain lg:h-12 lg:max-w-48"
            />
          } @else {
            {{ site.content.business.name }}
          }
        </a>
        <span class="flex-1"></span>
        <nav class="hidden items-center gap-6 lg:flex" aria-label="Navigation principale">
          @for (link of links(); track link.key) {
            <a
              [routerLink]="link.route"
              [fragment]="link.fragment"
              routerLinkActive
              [routerLinkActiveOptions]="activeOptions"
              ariaCurrentWhenActive="page"
              class="py-2 text-sm font-medium text-ink-2 hover:text-ink"
              >{{ link.label }}</a
            >
          }
        </nav>
        <a
          [href]="tel"
          class="style-button inline-flex h-11 shrink-0 items-center gap-2 rounded-field bg-accent px-4 text-sm font-semibold text-ink hover:bg-accent-hover"
        >
          <ng-icon name="lucidePhone" size="16" aria-hidden="true" />
          <span class="hidden sm:inline">{{ site.content.business.phone }}</span>
          <span class="sm:hidden"
            >Appeler<span class="sr-only"> le {{ site.content.business.phone }}</span></span
          >
        </a>
      </div>
    </div>
    <!-- Mobile : liens des sections sur une ligne défilante, sous l'en-tête (aucun JavaScript,
         rien ne reste ouvert par-dessus la page après un choix). -->
    @if (links().length) {
      <nav
        class="flex [scrollbar-width:none] gap-2 overflow-x-auto border-b border-line bg-surface px-5 py-2 sm:px-8 lg:hidden"
        aria-label="Navigation principale"
      >
        @for (link of links(); track link.key) {
          <a
            [routerLink]="link.route"
            [fragment]="link.fragment"
            routerLinkActive
            [routerLinkActiveOptions]="activeOptions"
            ariaCurrentWhenActive="page"
            class="inline-flex min-h-11 shrink-0 items-center rounded-full border border-line px-4 text-sm font-medium text-ink-2"
            >{{ link.label }}</a
          >
        }
      </nav>
    }
  `,
})
export class SiteHeader {
  protected readonly site = inject(SITE);
  protected readonly tel = telHref(this.site.content.business.phone);
  protected readonly logo = this.site.content.business.logo;
  /** Lien de la page courante (aria-current) ; une ancre de l'accueil ne l'est jamais seule. */
  protected readonly activeOptions: IsActiveMatchOptions = {
    paths: 'exact',
    fragment: 'exact',
    queryParams: 'ignored',
    matrixParams: 'ignored',
  };

  /**
   * Liens de la navigation, dans l'ordre des sections : une section de l'accueil mène à son
   * ancre, une page (site multipage) apparaît une fois, à la place de sa première section.
   */
  protected readonly links = computed(() => {
    const multiPage = this.site.multiPage === true;
    const seen = new Set<string>();
    return enabledSections(this.site.content)
      .filter((section) => NAV_LABELS[section.type] && hasContent(section))
      .flatMap((section) => {
        const page = pageOfSection(this.site.content, section.id, multiPage);
        if (!page) {
          return [
            {
              key: section.id,
              route: '/',
              fragment: section.id as string | undefined,
              label: NAV_LABELS[section.type] ?? '',
            },
          ];
        }
        if (seen.has(page.slug)) return [];
        seen.add(page.slug);
        return [{ key: page.slug, route: `/${page.slug}`, fragment: undefined, label: page.title }];
      });
  });
}

/** Une section sans contenu n'est pas affichée (galerie vide, avis pas encore synchronisés). */
export function hasContent(section: Section): boolean {
  if (section.type === 'gallery') return section.items.length > 0;
  if (section.type === 'reviews') return !!section.googleSummary || section.items.length > 0;
  if (section.type === 'area') return section.cities.length > 0 || !!section.text;
  return true;
}
