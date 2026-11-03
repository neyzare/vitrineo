import { PAGE_SLUG_PATTERN } from '@weboria/shared-types';
import { z } from 'zod';
import {
  CITY_PAGES_MAX,
  type CityPage,
  cityPageSchema,
  findSection,
  type SiteContent,
} from './site-content.schema';
import { tradeDefinition } from './trades';

/**
 * Pages par ville (formule Premium, référencement local), partagées par le rendu des sites,
 * le sitemap, l'API, le worker et l'éditeur. Adresse : `/ville/<slug>` (`ville` est réservé
 * aux pages du site).
 */

/** Préfixe des adresses des pages par ville. */
export const CITY_PAGE_PREFIX = 'ville';

function cityPagesOf(content: SiteContent): readonly CityPage[] {
  // `?? []` : contenu venu d'un cache ou d'un service d'avant les pages par ville.
  return (content as { cityPages?: readonly CityPage[] }).cityPages ?? [];
}

/** Pages par ville servies : seulement avec le droit de la formule. */
export function visibleCityPages(content: SiteContent, allowed: boolean): readonly CityPage[] {
  return allowed ? cityPagesOf(content) : [];
}

/** Chemin d'une page par ville, relatif à la base du document (`ville/amboise`). */
export function cityPagePath(page: Pick<CityPage, 'slug'>): string {
  return `${CITY_PAGE_PREFIX}/${page.slug}`;
}

/** « Saint-Cyr-sur-Loire » → `saint-cyr-sur-loire` ; `null` si rien d'utilisable. */
export function citySlug(city: string): string | null {
  const slug = city
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
  return PAGE_SLUG_PATTERN.test(slug) ? slug : null;
}

/** Les pages par ville ont-elles changé entre deux contenus ? (droit vérifié par l'API) */
export function cityPagesChanged(before: SiteContent | null, after: SiteContent): boolean {
  return JSON.stringify(before ? cityPagesOf(before) : []) !== JSON.stringify(cityPagesOf(after));
}

/** Communes proposées pour des pages : celles de la zone d'intervention, sans la ville du siège. */
export function suggestedCities(content: SiteContent): string[] {
  const home = citySlug(content.business.address.city);
  const cities = findSection(content, 'area')?.cities ?? [];
  return [...new Set(cities)].filter((city) => citySlug(city) && citySlug(city) !== home);
}

/**
 * Page par ville sans IA (IA indisponible) : textes simples à partir du métier et des services.
 * Le client est invité à les personnaliser (une page trop générique est peu utile pour Google).
 */
export function defaultCityPage(
  content: SiteContent,
  trade: string,
  city: string,
): CityPage | null {
  const slug = citySlug(city);
  if (!slug) return null;
  const definition = tradeDefinition(trade);
  const noun = definition.noun;
  const name = content.business.name;
  const services = findSection(content, 'services')?.items.map((item) => item.title) ?? [];
  const list = services.slice(0, 3).join(', ').toLowerCase();
  return {
    slug,
    city,
    title: `${capitalize(noun)} à ${city}`.slice(0, 90),
    intro: (
      `${name} intervient à ${city} et dans ses environs` +
      (list ? ` : ${list}.` : '.') +
      ` Basés à ${content.business.address.city}, nous connaissons bien le secteur et nous ` +
      `vous répondons rapidement.`
    ).slice(0, 900),
    seo: {
      title: `${capitalize(noun)} à ${city} | ${name}`.slice(0, 70),
      description: `${name}, ${noun} à ${city}${list ? ` : ${list}` : ''}. Contactez-nous.`.slice(
        0,
        170,
      ),
    },
  };
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

// --- Rédaction par l'IA ----------------------------------------------------------------

/**
 * Ce qui est envoyé à l'IA (`CityPagesGeneration.input`) : le métier, l'entreprise et ses
 * services, la ville du siège et les villes à rédiger. Aucune donnée personnelle (ni
 * téléphone, ni adresse précise, ni mentions légales).
 */
export const cityPagesInputSchema = z.object({
  trade: z.string().max(40),
  /** « plombier », « institut de beauté » (métier « autre » : celui saisi). */
  noun: z.string().trim().min(1).max(60),
  businessName: z.string().trim().min(1).max(80),
  baseCity: z.string().trim().min(1).max(80),
  services: z
    .array(z.object({ title: z.string().max(60), description: z.string().max(200) }))
    .max(12),
  cities: z.array(z.string().trim().min(1).max(60)).min(1).max(CITY_PAGES_MAX),
});
export type CityPagesInput = z.infer<typeof cityPagesInputSchema>;

/** Réponse attendue du modèle : une page par ville demandée, dans l'ordre (sans adresse). */
export const cityPagesOutputSchema = z.object({
  pages: z
    .array(cityPageSchema.omit({ slug: true }))
    .min(1)
    .max(CITY_PAGES_MAX),
});
export type CityPagesOutput = z.infer<typeof cityPagesOutputSchema>;

/** Données envoyées à l'IA pour ces villes, depuis le contenu du site. */
export function cityPagesInput(
  content: SiteContent,
  trade: string,
  cities: readonly string[],
): CityPagesInput {
  return cityPagesInputSchema.parse({
    trade,
    noun: tradeDefinition(trade).noun,
    businessName: content.business.name,
    baseCity: content.business.address.city,
    services: (findSection(content, 'services')?.items ?? []).map(({ title, description }) => ({
      title,
      description,
    })),
    cities,
  });
}

/** Pages rédigées, avec leur adresse ; une ville sans adresse possible est écartée. */
export function withSlugs(output: CityPagesOutput): CityPage[] {
  return output.pages.flatMap((page) => {
    const slug = citySlug(page.city);
    return slug ? [{ slug, ...page }] : [];
  });
}
