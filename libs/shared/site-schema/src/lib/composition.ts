import { PAGE_SLUG_PATTERN, SITE_STYLES, type SiteStyle } from '@vitrio/shared-types';
import { z } from 'zod';
import {
  RESERVED_PAGE_SLUGS,
  SECTION_VARIANTS,
  type SectionType,
  type SectionVariant,
} from './site-content.schema';
import { type TradeCategory, tradeDefinition, tradeSections } from './trades';

/**
 * Composition d'un site (étape 20) : style, disposition de chaque section, ordre et pages.
 * Proposée par l'IA à partir de l'activité, dans des listes fermées vérifiées par ce schéma
 * (la sortie structurée du modèle ne fait que les décrire) ; sinon composition par défaut de la
 * catégorie du métier. Appliquée par `buildOnboardingContent`.
 */

/** Sections dont l'IA choisit l'ordre et la disposition (l'en-tête reste en tête, les
 * mentions légales à la fin). */
export const COMPOSABLE_SECTIONS = [
  'services',
  'emergency',
  'gallery',
  'reviews',
  'area',
  'contact',
  'about',
  'benefits',
  'process',
  'faq',
] as const;
export type ComposableSection = (typeof COMPOSABLE_SECTIONS)[number];

/** Identifiants des sections créées à l'inscription (ancres des pages). */
export const ONBOARDING_SECTION_IDS: Readonly<Record<SectionType, string>> = {
  hero: 'accueil',
  services: 'services',
  emergency: 'urgences',
  gallery: 'realisations',
  reviews: 'avis',
  area: 'zone',
  contact: 'contact',
  about: 'a-propos',
  benefits: 'atouts',
  process: 'deroule',
  faq: 'faq',
  legal: 'mentions-legales',
};

const text = (max: number) => z.string().trim().min(1).max(max);

const sectionChoiceSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('services'), variant: z.enum(SECTION_VARIANTS.services) }),
  z.object({ type: z.literal('emergency'), variant: z.enum(SECTION_VARIANTS.emergency) }),
  z.object({ type: z.literal('gallery'), variant: z.enum(SECTION_VARIANTS.gallery) }),
  z.object({ type: z.literal('reviews'), variant: z.enum(SECTION_VARIANTS.reviews) }),
  z.object({ type: z.literal('area'), variant: z.enum(SECTION_VARIANTS.area) }),
  z.object({ type: z.literal('contact'), variant: z.enum(SECTION_VARIANTS.contact) }),
  z.object({ type: z.literal('about'), variant: z.enum(SECTION_VARIANTS.about) }),
  z.object({ type: z.literal('benefits'), variant: z.enum(SECTION_VARIANTS.benefits) }),
  z.object({ type: z.literal('process'), variant: z.enum(SECTION_VARIANTS.process) }),
  z.object({ type: z.literal('faq'), variant: z.enum(SECTION_VARIANTS.faq) }),
]);

export const compositionSchema = z.object({
  style: z.enum(SITE_STYLES),
  hero: z.enum(SECTION_VARIANTS.hero),
  /** Sections après l'en-tête, dans l'ordre d'affichage, chacune avec sa disposition. */
  sections: z.array(sectionChoiceSchema).min(1).max(COMPOSABLE_SECTIONS.length),
  /** Pages en plus de l'accueil (formules Pro et Premium), seulement si c'est utile. */
  pages: z
    .array(
      z.object({
        slug: z
          .string()
          .regex(PAGE_SLUG_PATTERN)
          .refine((slug) => !(RESERVED_PAGE_SLUGS as readonly string[]).includes(slug), {
            message: 'Cette adresse est réservée.',
          }),
        title: text(60),
        description: text(170),
        sections: z.array(z.enum(COMPOSABLE_SECTIONS)).min(1).max(4),
      }),
    )
    .max(3),
});
export type Composition = z.infer<typeof compositionSchema>;

/** Sections composables pour ce métier (urgences seulement si elles sont proposées). */
export function composableSections(trade: string, emergency: boolean): ComposableSection[] {
  return tradeSections(trade).filter(
    (type): type is ComposableSection =>
      (COMPOSABLE_SECTIONS as readonly string[]).includes(type) &&
      (type !== 'emergency' || emergency),
  );
}

/**
 * Erreurs de cohérence d'une composition (au-delà du schéma), formulées pour être renvoyées
 * au modèle : sections hors du métier ou en double, pages qui citent une section absente ou
 * déjà sur une autre page, adresses en double.
 */
export function compositionIssues(
  composition: Composition,
  allowed: readonly ComposableSection[],
): string[] {
  const issues: string[] = [];
  const types = composition.sections.map((section) => section.type);
  const unknown = types.filter((type) => !allowed.includes(type));
  if (unknown.length) {
    issues.push(
      `composition.sections : types non disponibles pour ce site (${unknown.join(', ')}) ; ` +
        `types possibles : ${allowed.join(', ')}.`,
    );
  }
  if (new Set(types).size !== types.length) {
    issues.push('composition.sections : chaque type de section une seule fois.');
  }
  const placed = new Set<string>();
  for (const page of composition.pages) {
    for (const type of page.sections) {
      if (!types.includes(type) || placed.has(type)) {
        issues.push(
          `composition.pages « ${page.slug} » : « ${type} » doit figurer dans composition.sections et sur une seule page.`,
        );
      }
      placed.add(type);
    }
  }
  if (types.length && types.every((type) => placed.has(type))) {
    issues.push('composition.pages : au moins une section doit rester sur l’accueil.');
  }
  const slugs = composition.pages.map((page) => page.slug);
  if (new Set(slugs).size !== slugs.length) {
    issues.push('composition.pages : adresses (slug) en double.');
  }
  return issues;
}

type DefaultLayout = {
  style: SiteStyle;
  hero: SectionVariant<'hero'>;
  variants: { [T in ComposableSection]: SectionVariant<T> };
};

/**
 * Composition par défaut d'une catégorie de métier : sans IA, deux métiers différents n'ont
 * pas le même site. Styles de la formule Essentiel : jamais une formule imposée sans choix. Les dispositions à photos se replient d'elles-mêmes sans photo.
 */
const CATEGORY_LAYOUTS: Readonly<Record<TradeCategory, DefaultLayout>> = {
  batiment: {
    style: 'SOCLE',
    hero: 'split',
    variants: {
      services: 'cards',
      emergency: 'banner',
      gallery: 'grid',
      reviews: 'cards',
      area: 'chips',
      contact: 'split',
      about: 'text',
      benefits: 'cards',
      process: 'steps',
      faq: 'accordion',
    },
  },
  beaute: {
    style: 'ECLAT',
    hero: 'centered',
    variants: {
      services: 'list',
      emergency: 'banner',
      gallery: 'featured',
      reviews: 'highlight',
      area: 'chips',
      contact: 'centered',
      about: 'split',
      benefits: 'list',
      process: 'steps',
      faq: 'accordion',
    },
  },
  sante: {
    style: 'CLAIR',
    hero: 'centered',
    variants: {
      services: 'list',
      emergency: 'banner',
      gallery: 'grid',
      reviews: 'cards',
      area: 'split',
      contact: 'split',
      about: 'text',
      benefits: 'list',
      process: 'steps',
      faq: 'accordion',
    },
  },
  sport: {
    style: 'CLAIR',
    hero: 'photo',
    variants: {
      services: 'alternating',
      emergency: 'banner',
      gallery: 'featured',
      reviews: 'highlight',
      area: 'chips',
      contact: 'centered',
      about: 'split',
      benefits: 'cards',
      process: 'steps',
      faq: 'accordion',
    },
  },
  commerce: {
    style: 'ECLAT',
    hero: 'split',
    variants: {
      services: 'cards',
      emergency: 'banner',
      gallery: 'featured',
      reviews: 'cards',
      area: 'chips',
      contact: 'split',
      about: 'split',
      benefits: 'cards',
      process: 'steps',
      faq: 'accordion',
    },
  },
  restauration: {
    style: 'ECLAT',
    hero: 'photo',
    variants: {
      services: 'alternating',
      emergency: 'banner',
      gallery: 'featured',
      reviews: 'highlight',
      area: 'chips',
      contact: 'centered',
      about: 'split',
      benefits: 'list',
      process: 'steps',
      faq: 'accordion',
    },
  },
  services: {
    style: 'CLAIR',
    hero: 'split',
    variants: {
      services: 'list',
      emergency: 'banner',
      gallery: 'grid',
      reviews: 'cards',
      area: 'split',
      contact: 'centered',
      about: 'text',
      benefits: 'list',
      process: 'steps',
      faq: 'accordion',
    },
  },
};

/** Composition par défaut : catégorie du métier, sections dans l'ordre du métier, sans page. */
export function defaultComposition(trade: string, emergency = true): Composition {
  const layout = CATEGORY_LAYOUTS[tradeDefinition(trade).category];
  return {
    style: layout.style,
    hero: layout.hero,
    sections: composableSections(trade, emergency).map(
      (type) => ({ type, variant: layout.variants[type] }) as Composition['sections'][number],
    ),
    pages: [],
  };
}

/** Disposition par défaut d'une section pour ce métier (section absente de la composition). */
export function defaultVariant(trade: string, type: ComposableSection): SectionVariant {
  return CATEGORY_LAYOUTS[tradeDefinition(trade).category].variants[type];
}
