import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import { enabledSections, type Section } from '@vitrio/site-schema';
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
 * visible. Sur mobile, le menu s'ouvre avec <details> : aucun JavaScript.
 */
@Component({
  selector: 'vs-site-header',
  imports: [RouterLink, NgIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'sticky top-0 z-30 block border-b border-line bg-surface/95 backdrop-blur' },
  template: `
    <div class="mx-auto flex h-16 max-w-6xl items-center gap-5 px-5 sm:px-8 lg:h-[72px]">
      <a
        routerLink="/"
        class="line-clamp-2 min-w-0 font-display text-base leading-tight font-bold text-ink sm:text-lg lg:text-xl"
      >
        {{ site.content.business.name }}
      </a>
      <span class="flex-1"></span>
      <nav class="hidden items-center gap-6 lg:flex" aria-label="Navigation principale">
        @for (link of links(); track link.id) {
          <a
            routerLink="/"
            [fragment]="link.id"
            class="text-sm font-medium text-ink-2 hover:text-ink"
            >{{ link.label }}</a
          >
        }
      </nav>
      <a
        [href]="tel"
        class="inline-flex h-11 shrink-0 items-center gap-2 rounded-field bg-accent px-4 text-sm font-semibold text-ink hover:bg-accent-hover"
      >
        <ng-icon name="lucidePhone" size="16" aria-hidden="true" />
        <span class="hidden sm:inline">{{ site.content.business.phone }}</span>
        <span class="sm:hidden">Appeler</span>
      </a>
      @if (links().length) {
        <details class="group relative lg:hidden">
          <summary
            class="flex size-11 cursor-pointer list-none items-center justify-center rounded-field border border-line text-ink [&::-webkit-details-marker]:hidden"
            aria-label="Menu"
          >
            <ng-icon name="lucideMenu" size="20" aria-hidden="true" />
          </summary>
          <nav
            class="absolute top-full right-0 mt-2 flex w-56 flex-col rounded-card border border-line bg-surface p-2 shadow-overlay"
            aria-label="Navigation principale"
          >
            @for (link of links(); track link.id) {
              <a
                routerLink="/"
                [fragment]="link.id"
                class="rounded-control px-3 py-3 text-[15px] font-medium text-ink-2 hover:bg-background"
                >{{ link.label }}</a
              >
            }
          </nav>
        </details>
      }
    </div>
  `,
})
export class SiteHeader {
  protected readonly site = inject(SITE);
  protected readonly tel = telHref(this.site.content.business.phone);

  protected readonly links = computed(() =>
    enabledSections(this.site.content)
      .filter((section) => NAV_LABELS[section.type] && hasContent(section))
      .map((section) => ({ id: section.id, label: NAV_LABELS[section.type] ?? '' })),
  );
}

/** Une section sans contenu n'est pas affichée (galerie vide, avis pas encore synchronisés). */
export function hasContent(section: Section): boolean {
  if (section.type === 'gallery') return section.items.length > 0;
  if (section.type === 'reviews') return section.count > 0 || section.items.length > 0;
  if (section.type === 'area') return section.cities.length > 0 || !!section.text;
  return true;
}
