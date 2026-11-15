import { PAGE_SLUG_PATTERN } from '@vitrio/shared-types';
import { z } from 'zod';

/**
 * Contenu d'un site client (JSON de `SiteContent.data`), partagé par l'API, le dashboard, le
 * rendu des sites et le seed. Aucun HTML : chaque texte est rendu échappé par Angular.
 *
 * Version du format : à incrémenter à chaque changement incompatible, avec une branche de
 * migration dans `parseSiteContent`.
 */
export const SITE_CONTENT_VERSION = 1;

const text = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) => z.string().trim().max(max).optional();

/**
 * Hôte local de développement (`localhost`, `*.localhost`) : toujours résolu vers la machine
 * elle-même, jamais servi en production. Seul hôte où une image peut être en http (stockage
 * S3 local, sans certificat).
 */
export function isLocalHostname(hostname: string): boolean {
  return hostname === 'localhost' || hostname.endsWith('.localhost');
}

/** URL d'image acceptable : https, ou http sur un hôte local ; sans paramètre ni fragment. */
export function isMediaUrl(value: string): boolean {
  // Sans paramètre ni fragment : une URL d'image ne doit porter aucun identifiant de suivi.
  if (/[?#]/.test(value)) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.username || url.password) return false;
  if (url.protocol === 'https:') return z.regexes.domain.test(url.hostname);
  return url.protocol === 'http:' && isLocalHostname(url.hostname);
}

/** Image hébergée (stockage de médias Vitrio) ; dimensions pour réserver la place. */
export const mediaSchema = z.object({
  // Le préfixe autorisé (stockage des médias Vitrio, dossier du site) est vérifié par l'API à
  // l'enregistrement et au rendu.
  url: z.string().max(500).refine(isMediaUrl, 'URL d’image en https, sans paramètre ni fragment.'),
  /** Texte alternatif ; vide pour une image décorative. */
  alt: z.string().trim().max(160),
  width: z.number().int().min(1).max(8000),
  height: z.number().int().min(1).max(8000),
});
export type Media = z.infer<typeof mediaSchema>;

export const WEEK_DAYS = [
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
  'SUNDAY',
] as const;
export type WeekDay = (typeof WEEK_DAYS)[number];

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Heure au format HH:MM.');

export const openingHoursSchema = z
  .object({ days: z.array(z.enum(WEEK_DAYS)).min(1).max(7), opens: time, closes: time })
  .refine((slot) => slot.opens < slot.closes, 'L’ouverture doit précéder la fermeture.');

const phone = z
  .string()
  .trim()
  .regex(/^\+?[0-9 ().-]{6,20}$/, 'Numéro de téléphone invalide.');

export const businessSchema = z.object({
  name: text(80),
  phone,
  email: z.email().max(254).optional(),
  address: z.object({
    street: text(120),
    postalCode: z.string().regex(/^\d{5}$/, 'Code postal à 5 chiffres.'),
    city: text(80),
  }),
  hours: z.array(openingHoursSchema).max(7),
  /** Précision affichée à côté des horaires (« urgences 7j/7 »). */
  hoursNote: optionalText(80),
  /** Logo affiché dans l'en-tête ; sans logo, le nom sert de logo texte. */
  logo: mediaSchema.optional(),
  /** Informations des mentions légales, générées automatiquement. */
  legal: z.object({
    legalName: text(120),
    /** « EI », « EURL », « SARL »… */
    legalForm: text(40),
    siret: z
      .string()
      .transform((value) => value.replace(/\s/g, ''))
      .pipe(z.string().regex(/^\d{14}$/, 'SIRET à 14 chiffres.')),
    vatNumber: optionalText(20),
    /** Immatriculation (« RCS Orléans », « RM 45 »). */
    registration: optionalText(80),
    shareCapital: optionalText(40),
    director: text(80),
    insurance: z
      .object({ insurer: text(80), policyNumber: text(40), coverage: optionalText(120) })
      .optional(),
    /**
     * Médiateur de la consommation (C. conso. L616-1), obligatoire pour un professionnel qui
     * travaille pour des particuliers ; demandé à l'onboarding (étape 10).
     */
    mediator: z
      .object({ name: text(120), url: z.url({ protocol: /^https$/ }).max(300) })
      .optional(),
  }),
});
export type Business = z.infer<typeof businessSchema>;

/**
 * Dispositions possibles par type de section (maquette SiteDispositions). La première est la
 * disposition d'origine, valeur par défaut : un contenu enregistré avant les dispositions
 * reste valide et s'affiche à l'identique. Ajouter une disposition est compatible ; en retirer
 * ou en renommer une impose une montée de `SITE_CONTENT_VERSION` avec migration. Déployer
 * l'API, le worker et les sites ensemble quand une disposition est ajoutée.
 */
export const SECTION_VARIANTS = {
  hero: ['split', 'photo', 'centered'],
  services: ['cards', 'list', 'alternating'],
  emergency: ['banner'],
  gallery: ['grid', 'featured'],
  reviews: ['cards', 'highlight'],
  area: ['chips', 'split'],
  contact: ['split', 'centered'],
  // `text` d'abord : `split` demande une photo, et se replie sur `text` sans elle.
  about: ['text', 'split'],
  benefits: ['cards', 'list'],
  process: ['steps'],
  faq: ['accordion'],
  legal: ['default'],
} as const;

const variant = <T extends keyof typeof SECTION_VARIANTS>(type: T) =>
  z.enum(SECTION_VARIANTS[type]).default(SECTION_VARIANTS[type][0]);

const sectionBase = {
  /** Identifiant stable (ancre de la page : `#services`). */
  id: z.string().regex(/^[a-z][a-z0-9-]{0,39}$/),
  enabled: z.boolean(),
};

export const heroSectionSchema = z.object({
  ...sectionBase,
  type: z.literal('hero'),
  variant: variant('hero'),
  badge: optionalText(80),
  title: text(90),
  subtitle: text(220),
  primaryCta: text(40),
  secondaryCta: optionalText(40),
  highlights: z.array(text(40)).max(3),
  image: mediaSchema.optional(),
});

export const servicesSectionSchema = z.object({
  ...sectionBase,
  type: z.literal('services'),
  variant: variant('services'),
  title: text(60),
  items: z
    .array(z.object({ title: text(60), description: text(200), image: mediaSchema.optional() }))
    .min(1)
    .max(12),
});

export const emergencySectionSchema = z.object({
  ...sectionBase,
  type: z.literal('emergency'),
  variant: variant('emergency'),
  title: text(80),
  text: text(300),
});

export const gallerySectionSchema = z.object({
  ...sectionBase,
  type: z.literal('gallery'),
  variant: variant('gallery'),
  title: text(60),
  items: z.array(z.object({ image: mediaSchema, caption: optionalText(120) })).max(24),
});

export const reviewsSectionSchema = z.object({
  ...sectionBase,
  type: z.literal('reviews'),
  variant: variant('reviews'),
  title: text(60),
  /**
   * Note moyenne et nombre d'avis, écrits UNIQUEMENT par la synchronisation Google (étape 13),
   * jamais par l'éditeur : une note saisie à la main ne doit pas être affichée comme une note
   * Google ni exposée dans les données structurées.
   */
  googleSummary: z
    .object({
      rating: z.number().min(1).max(5),
      count: z.number().int().min(1),
      syncedAt: z.iso.datetime(),
    })
    .optional(),
  /** Témoignages affichés (choisis parmi les avis synchronisés ou saisis par l'artisan). */
  items: z
    .array(z.object({ author: text(40), text: text(300), rating: z.number().int().min(1).max(5) }))
    .max(6),
});

export const areaSectionSchema = z.object({
  ...sectionBase,
  type: z.literal('area'),
  variant: variant('area'),
  title: text(60),
  text: optionalText(300),
  cities: z.array(text(60)).max(40),
});

export const contactSectionSchema = z.object({
  ...sectionBase,
  type: z.literal('contact'),
  variant: variant('contact'),
  title: text(60),
  text: optionalText(300),
});

/** À propos : qui est le professionnel, en quelques phrases (paragraphes séparés par une ligne vide). */
export const aboutSectionSchema = z.object({
  ...sectionBase,
  type: z.literal('about'),
  variant: variant('about'),
  title: text(60),
  text: text(600),
  image: mediaSchema.optional(),
});

/** Atouts : ce que le client y gagne, en quelques points. */
export const benefitsSectionSchema = z.object({
  ...sectionBase,
  type: z.literal('benefits'),
  variant: variant('benefits'),
  title: text(60),
  items: z
    .array(z.object({ title: text(40), text: text(160) }))
    .min(1)
    .max(4),
});

/** Déroulé : les étapes d'une intervention ou d'un rendez-vous, dans l'ordre. */
export const processSectionSchema = z.object({
  ...sectionBase,
  type: z.literal('process'),
  variant: variant('process'),
  title: text(60),
  steps: z
    .array(z.object({ title: text(50), text: text(200) }))
    .min(1)
    .max(5),
});

/** Questions fréquentes. */
export const faqSectionSchema = z.object({
  ...sectionBase,
  type: z.literal('faq'),
  variant: variant('faq'),
  title: text(60),
  items: z
    .array(z.object({ question: text(120), answer: text(400) }))
    .min(1)
    .max(8),
});

/** Mentions légales et RGPD : obligatoires, générées depuis `business.legal`. */
export const legalSectionSchema = z.object({
  ...sectionBase,
  type: z.literal('legal'),
  variant: variant('legal'),
  enabled: z.literal(true),
});

export const sectionSchema = z.discriminatedUnion('type', [
  heroSectionSchema,
  servicesSectionSchema,
  emergencySectionSchema,
  gallerySectionSchema,
  reviewsSectionSchema,
  areaSectionSchema,
  contactSectionSchema,
  aboutSectionSchema,
  benefitsSectionSchema,
  processSectionSchema,
  faqSectionSchema,
  legalSectionSchema,
]);
export type Section = z.infer<typeof sectionSchema>;
/** Section avant validation : `variant` facultatif (disposition d'origine par défaut). */
export type SectionInput = z.input<typeof sectionSchema>;
export type SectionType = Section['type'];
export type SectionOf<T extends SectionType> = Extract<Section, { type: T }>;

/**
 * Chemins des sites qui ne peuvent pas devenir des pages : pages fixes, routes du serveur des
 * sites (formulaire, statistiques, aperçu, santé), fichiers, et `ville` (futures pages par
 * ville, Premium). Confrontés aux routes réelles par un test (apps/sites).
 */
export const RESERVED_PAGE_SLUGS = [
  'mentions-legales',
  'confidentialite',
  'merci',
  'demande',
  'collect',
  'e',
  'healthz',
  'apercu',
  'ville',
  'media',
  'assets',
  'api',
] as const;

/** Types de section qui restent toujours sur l'accueil. */
export const HOME_ONLY_SECTIONS: readonly SectionType[] = ['hero', 'legal'];

/**
 * Page d'un site multipage (formules Pro et Premium) : elle référence des sections du contenu
 * par identifiant. L'accueil affiche les sections qui ne sont sur aucune page. Objet strict :
 * une future page de service détaillé ajoutera un champ avec une valeur par défaut.
 */
export const sitePageSchema = z
  .object({
    slug: z
      .string()
      .regex(PAGE_SLUG_PATTERN)
      .refine((slug) => !(RESERVED_PAGE_SLUGS as readonly string[]).includes(slug), {
        message: 'Cette adresse est réservée.',
      }),
    title: text(60),
    description: text(170),
    sections: z.array(sectionBase.id).min(1).max(8),
  })
  .strict();
export type SitePage = z.infer<typeof sitePageSchema>;

/** Pages par ville au plus (formule Premium). */
export const CITY_PAGES_MAX = 10;

/**
 * Page par ville (formule Premium, référencement local) : `/ville/<slug>`, rédigée pour une
 * commune desservie (titre, introduction propre à la ville, titre et description Google). Les
 * services, avis et contact du site y sont repris. Sans le droit, elle n'est pas servie.
 */
export const cityPageSchema = z
  .object({
    slug: z.string().regex(PAGE_SLUG_PATTERN),
    city: text(60),
    title: text(90),
    /** Un ou deux paragraphes (séparés par une ligne vide), propres à cette ville. */
    intro: text(900),
    seo: z.object({ title: text(70), description: text(170) }),
  })
  .strict();
export type CityPage = z.infer<typeof cityPageSchema>;

export const siteContentSchema = z
  .object({
    version: z.literal(SITE_CONTENT_VERSION),
    business: businessSchema,
    seo: z.object({ title: text(70), description: text(170) }),
    /** Sections dans l'ordre d'affichage : une seule par type, identifiants uniques. */
    sections: z
      .array(sectionSchema)
      .min(1)
      .max(12)
      .refine((sections) => unique(sections.map((section) => section.type)), {
        message: 'Une seule section par type.',
      })
      .refine((sections) => unique(sections.map((section) => section.id)), {
        message: 'Identifiants de section en double.',
      })
      .refine((sections) => sections.some((section) => section.type === 'legal'), {
        message: 'La section des mentions légales est obligatoire.',
      }),
    /** Pages en plus de l'accueil (sans effet en Essentiel : tout reste sur l'accueil). */
    pages: z.array(sitePageSchema).max(6).default([]),
    /** Pages par ville (Premium) ; sans le droit, gardées sans être servies. */
    cityPages: z.array(cityPageSchema).max(CITY_PAGES_MAX).default([]),
  })
  .superRefine((content, ctx) => {
    const types = new Map(content.sections.map((section) => [section.id, section.type]));
    const placed = new Set<string>();
    content.pages.forEach((page, index) => {
      for (const id of page.sections) {
        const type = types.get(id);
        if (!type || HOME_ONLY_SECTIONS.includes(type) || placed.has(id)) {
          ctx.addIssue({
            code: 'custom',
            path: ['pages', index, 'sections'],
            message: 'Section inconnue, réservée à l’accueil ou déjà sur une autre page.',
          });
        }
        placed.add(id);
      }
    });
    if (!unique(content.pages.map((page) => page.slug))) {
      ctx.addIssue({ code: 'custom', path: ['pages'], message: 'Adresses de page en double.' });
    }
    if (!unique(content.cityPages.map((page) => page.slug))) {
      ctx.addIssue({ code: 'custom', path: ['cityPages'], message: 'Villes en double.' });
    }
  });

export type SiteContent = z.infer<typeof siteContentSchema>;
/** Contenu avant validation (entrée de `siteContentSchema.parse`). */
export type SiteContentInput = z.input<typeof siteContentSchema>;

export type ParsedSiteContent =
  { success: true; data: SiteContent } | { success: false; error: string };

/**
 * Lit un contenu stocké selon sa version de format (`SiteContent.schemaVersion`). Point
 * d'entrée unique de la lecture : une future v2 ajoutera ici la migration depuis la v1.
 */
export function parseSiteContent(data: unknown, schemaVersion: number): ParsedSiteContent {
  if (schemaVersion !== SITE_CONTENT_VERSION) {
    return { success: false, error: `Version de contenu non prise en charge : ${schemaVersion}.` };
  }
  const result = siteContentSchema.safeParse(data);
  return result.success
    ? { success: true, data: result.data }
    : { success: false, error: z.prettifyError(result.error) };
}

export type SectionVariant<T extends SectionType = SectionType> =
  (typeof SECTION_VARIANTS)[T][number];

/**
 * Disposition réellement rendue : celle de la section si elle a ce qu'il lui faut, sinon la
 * disposition d'origine (photo plein fond sans photo, galerie mise en avant avec moins de 5
 * photos, variante inconnue venue d'un cache ou d'un déploiement décalé).
 */
export function effectiveVariant<T extends SectionType>(section: SectionOf<T>): SectionVariant<T> {
  const variants: readonly string[] = SECTION_VARIANTS[section.type];
  const fallback = variants[0] as SectionVariant<T>;
  const current = section as Section;
  const chosen: string | undefined = current.variant;
  if (!chosen || !variants.includes(chosen)) return fallback;
  if (current.type === 'hero' && chosen === 'photo' && !current.image) return fallback;
  if (current.type === 'about' && chosen === 'split' && !current.image) return fallback;
  if (current.type === 'gallery' && chosen === 'featured' && current.items.length < 5) {
    return fallback;
  }
  if (current.type === 'reviews' && chosen === 'highlight' && current.items.length === 0) {
    return fallback;
  }
  if (current.type === 'services' && chosen === 'alternating' && current.items.length > 6) {
    return fallback;
  }
  return chosen as SectionVariant<T>;
}

/** Sections affichées, dans l'ordre. */
export function enabledSections(content: SiteContent): Section[] {
  return content.sections.filter((section) => section.enabled);
}

/** Section d'un type donné, si elle existe et est activée. */
export function findSection<T extends SectionType>(
  content: SiteContent,
  type: T,
): SectionOf<T> | undefined {
  return content.sections.find(
    (section): section is SectionOf<T> => section.type === type && section.enabled,
  );
}

function unique(values: readonly string[]): boolean {
  return new Set(values).size === values.length;
}
