import { findSection, schemaOrgType } from '@weboria/site-schema';
import { SCHEMA_ORG_DAYS } from './format';
import type { RenderedSite } from './site';

/**
 * Données structurées schema.org (`Plumber`, sinon `LocalBusiness`) : fiche d'entreprise
 * locale pour Google. URL absolue depuis le domaine canonique.
 */
export function localBusinessJsonLd(site: RenderedSite): Record<string, unknown> {
  const { business } = site.content;
  const reviews = findSection(site.content, 'reviews');
  const area = findSection(site.content, 'area');
  return {
    '@context': 'https://schema.org',
    '@type': schemaOrgType(site.trade),
    // Identifiant stable : la même entreprise est décrite sur chaque page du site.
    '@id': `https://${site.canonicalHost}/#entreprise`,
    name: business.name,
    url: `https://${site.canonicalHost}/`,
    telephone: business.phone,
    ...(business.email ? { email: business.email } : {}),
    address: {
      '@type': 'PostalAddress',
      streetAddress: business.address.street,
      postalCode: business.address.postalCode,
      addressLocality: business.address.city,
      addressCountry: 'FR',
    },
    ...(area?.cities.length
      ? { areaServed: area.cities.map((city) => ({ '@type': 'City', name: city })) }
      : {}),
    ...(business.hours.length
      ? {
          openingHoursSpecification: business.hours.map((slot) => ({
            '@type': 'OpeningHoursSpecification',
            dayOfWeek: slot.days.map((day) => SCHEMA_ORG_DAYS[day]),
            opens: slot.opens,
            closes: slot.closes,
          })),
        }
      : {}),
    // Note exposée seulement si elle vient de Google (synchronisée), jamais auto-déclarée.
    ...(reviews?.googleSummary
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: reviews.googleSummary.rating,
            reviewCount: reviews.googleSummary.count,
          },
        }
      : {}),
  };
}

/**
 * JSON sûr dans un `<script type="application/ld+json">` : `<`, `>` et `&` échappés (pas de
 * `</script>` possible depuis un texte saisi), ainsi que les séparateurs de ligne U+2028/2029.
 */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/** Fil d'Ariane d'une page d'un site multipage (Accueil, puis la page). */
export function breadcrumbJsonLd(
  site: RenderedSite,
  page: { title: string; path: string },
): Record<string, unknown> {
  const home = `https://${site.canonicalHost}/`;
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Accueil', item: home },
      {
        '@type': 'ListItem',
        position: 2,
        name: page.title,
        item: `https://${site.canonicalHost}${page.path}`,
      },
    ],
  };
}
