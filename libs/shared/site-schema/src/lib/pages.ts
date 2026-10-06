import {
  HOME_ONLY_SECTIONS,
  type Section,
  type SiteContent,
  type SitePage,
} from './site-content.schema';

/**
 * Placement des sections dans les pages (étape 19), partagé par le rendu des sites, le
 * formulaire `/demande`, le sitemap, l'API et l'aperçu du dashboard. Sans le droit
 * `multiPage` (Essentiel), il n'y a que l'accueil : les pages restent dans le contenu, sans
 * effet, et reviennent si la formule le permet de nouveau.
 */

function pagesOf(content: SiteContent): readonly SitePage[] {
  // `?? []` : contenu venu d'un cache ou d'un service d'avant les pages.
  return (content as { pages?: readonly SitePage[] }).pages ?? [];
}

/**
 * Section qui a de quoi s'afficher (une galerie vide ou des avis pas encore synchronisés ne
 * le sont pas) : le rendu, le menu, le sitemap et les redirections en dépendent.
 */
export function hasContent(section: Section): boolean {
  if (section.type === 'gallery') return section.items.length > 0;
  if (section.type === 'reviews') return !!section.googleSummary || section.items.length > 0;
  if (section.type === 'area') return section.cities.length > 0 || !!section.text;
  return true;
}

/** Pages affichées : droit multipage, et au moins une section activée avec du contenu. */
export function visiblePages(content: SiteContent, multiPage: boolean): SitePage[] {
  if (!multiPage) return [];
  const enabled = new Set(
    content.sections.filter((s) => s.enabled && hasContent(s)).map((s) => s.id),
  );
  return pagesOf(content).filter((page) => page.sections.some((id) => enabled.has(id)));
}

/** Page qui affiche une section ; `null` : l'accueil. */
export function pageOfSection(
  content: SiteContent,
  sectionId: string,
  multiPage: boolean,
): SitePage | null {
  return visiblePages(content, multiPage).find((page) => page.sections.includes(sectionId)) ?? null;
}

/** Sections activées d'une page (`null` : l'accueil), dans l'ordre du contenu. */
export function sectionsOfPage(
  content: SiteContent,
  page: SitePage | null,
  multiPage: boolean,
): Section[] {
  const pages = visiblePages(content, multiPage);
  return content.sections.filter((section) => {
    if (!section.enabled) return false;
    const owner = pages.find((candidate) => candidate.sections.includes(section.id)) ?? null;
    return owner?.slug === page?.slug;
  });
}

/**
 * Chemin d'une section, relatif à la base du document (`<base href>` : `/` sur le site,
 * `/apercu/<jeton>/` dans l'aperçu) : `''` pour l'accueil, sinon le slug. À combiner avec
 * `routerLink` et `fragment`, jamais en `href="#id"` (résolu sur l'accueil).
 */
export function sectionRoute(content: SiteContent, sectionId: string, multiPage: boolean): string {
  return pageOfSection(content, sectionId, multiPage)?.slug ?? '';
}

/**
 * Pages de la référence (la version en ligne), sans les sections absentes du contenu, ni
 * celles réservées à l'accueil ; une page devenue vide disparaît. Ne lève jamais d'erreur :
 * la recopie à l'enregistrement ne doit pas rendre un brouillon invalide.
 */
export function pagesFor(reference: SiteContent | null, content: SiteContent): SitePage[] {
  const ids = new Set(
    content.sections.filter((s) => !HOME_ONLY_SECTIONS.includes(s.type)).map((s) => s.id),
  );
  const placed = new Set<string>();
  return (reference ? pagesOf(reference) : [])
    .map((page) => ({
      ...page,
      sections: page.sections.filter((id) => {
        if (!ids.has(id) || placed.has(id)) return false;
        placed.add(id);
        return true;
      }),
    }))
    .filter((page) => page.sections.length > 0);
}
