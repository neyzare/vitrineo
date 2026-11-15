import {
  AVAILABLE_SITE_STYLES,
  OFFERED_SITE_STYLES,
  styleAllowed,
  effectivePlan,
  normalizeCustomHostname,
  PLAN_IDS,
  type PlanId,
  SITE_COLOR_PALETTE,
  SITE_FONTS,
  SITE_STYLES,
  type SubscriptionStatus,
} from '@vitrio/shared-types';
import { z } from 'zod';
import {
  type Business,
  businessSchema,
  mediaSchema,
  SECTION_VARIANTS,
  type SectionInput,
  SITE_CONTENT_VERSION,
  type SiteContent,
  siteContentSchema,
  type SitePage,
} from './site-content.schema';
import {
  COMPOSABLE_SECTIONS,
  composableSections,
  type Composition,
  compositionIssues,
  compositionSchema,
  defaultComposition,
  defaultVariant,
  ONBOARDING_SECTION_IDS,
} from './composition';
import { MODEL_HOST_PREFIX, modelComposition, SITE_MODEL_IDS, siteModel } from './models';
import { stockMedia } from './media';
import { STOCK_IMAGES } from './stock-images';
import {
  TRADE_IDS,
  type TradeDefinition,
  type TradeId,
  tradeDefinition,
  tradeSections,
} from './trades';

/**
 * Inscription en 6 étapes (maquettes Onb1Metier à Onb6Succes) : réponses enregistrées étape
 * par étape (`Site.onboarding`), copie rédigée par l'IA, puis contenu du site construit de
 * façon déterministe. L'IA ne rédige que des textes : téléphone, adresse et mentions légales
 * viennent toujours de la saisie.
 */

/** Étapes de l'assistant, dans l'ordre (`Site.onboardingStep` = index + 1). */
export const ONBOARDING_STEPS = [
  'metier',
  'activite',
  'style',
  'domaine',
  'formule',
  'succes',
] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

// --- Sous-domaine -------------------------------------------------------------

/**
 * Sous-domaines jamais attribués à un client : hôtes de Vitrio (aperçu, API, dashboard), et
 * noms qui prêteraient à confusion (hameçonnage).
 */
export const RESERVED_SLUGS: ReadonlySet<string> = new Set([
  'admin',
  'api',
  'apercu',
  'app',
  'assets',
  'blog',
  'cdn',
  'dashboard',
  'help',
  'mail',
  'media',
  'preview',
  'smtp',
  'static',
  'status',
  'support',
  'test',
  'vitrio',
  'www',
]);

/** Libellé DNS : 3 à 63 caractères, minuscules, chiffres et tirets, pas de tiret aux bords. */
export const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,61}[a-z0-9])$/;

/** « Plomberie Martin & Fils » → `plomberie-martin-fils` (sans accents, 63 caractères au plus). */
export function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 63)
    .replace(/-+$/g, '');
}

/** Raison du refus d'un sous-domaine, ou `null` s'il est acceptable (disponibilité à part). */
export function slugIssue(slug: string): string | null {
  if (!SLUG_PATTERN.test(slug) || slug.includes('--')) {
    return '3 à 63 caractères : lettres minuscules, chiffres et tirets.';
  }
  // `modele-` : sites d'exemple des modèles de la landing (`modele-<id>.<domaine>`).
  if (RESERVED_SLUGS.has(slug) || slug.startsWith('tmp-') || slug.startsWith(MODEL_HOST_PREFIX)) {
    return 'Cette adresse est réservée.';
  }
  return null;
}

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .superRefine((slug, ctx) => {
    const issue = slugIssue(slug);
    if (issue) ctx.addIssue({ code: 'custom', message: issue });
  });

// --- SIRET ----------------------------------------------------------------------

/** SIRET (14 chiffres, clé de Luhn ; La Poste a sa propre règle). */
export function isValidSiret(value: string): boolean {
  if (!/^\d{14}$/.test(value)) return false;
  // Établissements de La Poste (SIREN 356000000) : somme des chiffres multiple de 5.
  if (value.startsWith('356000000')) {
    return [...value].reduce((sum, digit) => sum + Number(digit), 0) % 5 === 0;
  }
  let sum = 0;
  for (let index = 0; index < 14; index++) {
    let digit = Number(value[13 - index]);
    if (index % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
}

export const siretSchema = z
  .string()
  .transform((value) => value.replace(/\s/g, ''))
  .pipe(z.string().refine(isValidSiret, 'SIRET invalide : vérifiez les 14 chiffres.'));

// --- Réponses, par étape -----------------------------------------------------------

const text = (max: number) => z.string().trim().min(1, 'Ce champ est obligatoire.').max(max);

/** Adresse web ou e-mail : jamais dans les réponses reprises par l'IA (le site les ajoute). */
const LINK_PATTERN = /https?:\/\/|www\.|@/i;
const noLink = (schema: z.ZodString) =>
  schema.refine((value) => !LINK_PATTERN.test(value), 'Sans adresse web ni e-mail.');

export const tradeStepSchema = z
  .object({
    trade: z.enum(TRADE_IDS),
    /** Métier décrit librement (« Autre métier »). */
    customTrade: z.string().trim().max(80).optional(),
  })
  .refine((step) => step.trade !== 'autre' || !!step.customTrade, {
    path: ['customTrade'],
    message: 'Décrivez votre métier.',
  });
export type TradeStep = z.infer<typeof tradeStepSchema>;

export const legalAnswersSchema = z.object({
  siret: siretSchema,
  legalName: text(120),
  legalForm: text(40),
  director: text(80),
  street: text(120),
  postalCode: z
    .string()
    .trim()
    .regex(/^\d{5}$/, 'Code postal à 5 chiffres.'),
  // 60 : la ville devient aussi une commune de la zone d'intervention (`area.cities`).
  city: text(60),
  /** Immatriculation (« RCS Orléans 123 456 789 », « RM 45 »), facultative. */
  registration: z.string().trim().max(80).optional(),
  /**
   * Médiateur de la consommation (C. conso. L616-1), obligatoire pour qui travaille pour des
   * particuliers ; proposé à l'inscription, complété ensuite si besoin.
   */
  mediatorName: z.string().trim().max(120).optional(),
  mediatorUrl: z
    .union([z.literal(''), z.url({ protocol: /^https$/, error: 'Adresse en https://.' }).max(300)])
    .optional(),
});
export type LegalAnswers = z.infer<typeof legalAnswersSchema>;

/** Clientèle visée : oriente le vocabulaire des textes. */
export const AUDIENCES = ['INDIVIDUALS', 'PROFESSIONALS', 'BOTH'] as const;
export type Audience = (typeof AUDIENCES)[number];
export const AUDIENCE_LABELS: Readonly<Record<Audience, string>> = {
  INDIVIDUALS: 'Des particuliers',
  PROFESSIONALS: 'Des professionnels',
  BOTH: 'Les deux',
};

/** Ton souhaité des textes (les métiers réglementés restent sobres quoi qu'il soit choisi). */
export const TONES = ['WARM', 'SOBER', 'DYNAMIC'] as const;
export type Tone = (typeof TONES)[number];
export const TONE_LABELS: Readonly<Record<Tone, string>> = {
  WARM: 'Chaleureux',
  SOBER: 'Sobre',
  DYNAMIC: 'Dynamique',
};

export const activityStepSchema = z.object({
  businessName: noLink(text(80)),
  phone: businessSchema.shape.phone,
  /** Ville et zone d'intervention, en clair (« Orléans et 20 km autour »). */
  zone: noLink(text(80)),
  services: z
    .array(noLink(text(60)))
    .min(1, 'Ajoutez au moins un service.')
    .max(8),
  /** « Ce qui vous distingue » : transmis à l'IA comme donnée, jamais comme consigne. */
  highlight: noLink(z.string().trim().max(400)).optional(),
  emergency: z.boolean(),
  // Facultatifs (étape 26) : des faits déclarés que l'IA peut citer, mot pour mot.
  /** Année de création de l'activité. */
  foundedYear: z
    .number()
    .int()
    .min(1900, 'Année invalide.')
    .refine((year) => year <= new Date().getFullYear(), 'Cette année n’est pas encore passée.')
    .optional(),
  /** Labels, certifications et diplômes déclarés (« RGE », « Qualibat »), sous sa responsabilité. */
  credentials: z
    .array(noLink(text(60)))
    .max(5)
    .optional(),
  audience: z.enum(AUDIENCES).optional(),
  tone: z.enum(TONES).optional(),
});
export type ActivityStep = z.infer<typeof activityStepSchema>;

export const styleStepSchema = z.object({
  style: z.enum(SITE_STYLES).refine((style) => AVAILABLE_SITE_STYLES.includes(style), {
    message: 'Ce style arrive bientôt.',
  }),
  primaryColor: z
    .string()
    .refine(
      (color) => SITE_COLOR_PALETTE.some((item) => item.toLowerCase() === color.toLowerCase()),
      'Couleur non proposée.',
    ),
  font: z.enum(SITE_FONTS),
  logo: mediaSchema.optional(),
  /**
   * Photos d'ambiance de la banque (étape 22), au choix du client : aucune par défaut, jamais
   * ajoutées sans lui. Placées dans l'en-tête puis les services.
   */
  photos: z.union([z.literal(0), z.literal(3), z.literal(6)]).default(0),
});
export type StyleStep = z.infer<typeof styleStepSchema>;

/** Nombres de photos d'ambiance proposés à l'étape Style. */
export const AMBIANCE_PHOTO_COUNTS = [0, 3, 6] as const;

/** Domaine saisi (acheté ou relié), normalisé ; contrôles complets côté serveur. */
export const customHostnameSchema = z
  .string()
  .max(260)
  .transform((value, ctx) => {
    const hostname = normalizeCustomHostname(value);
    if (!hostname) {
      ctx.addIssue({ code: 'custom', message: 'Nom de domaine invalide (ex. mon-entreprise.fr).' });
      return z.NEVER;
    }
    return hostname;
  });

/**
 * Adresse du site : le sous-domaine gratuit est toujours créé (`slug`) ; `choice` ajoute le
 * domaine inclus dans la formule (acheté après le premier paiement) ou le domaine de
 * l'artisan (relié par ses DNS). Sans `choice` : sous-domaine seul.
 */
export const domainStepSchema = z.object({
  slug: slugSchema,
  choice: z
    .discriminatedUnion('kind', [
      z.object({ kind: z.literal('purchase'), hostname: customHostnameSchema }),
      z.object({ kind: z.literal('connect'), hostname: customHostnameSchema }),
    ])
    .optional(),
});
export type DomainStep = z.infer<typeof domainStepSchema>;

export const planStepSchema = z.object({ plan: z.enum(PLAN_IDS) });
export type PlanStep = z.infer<typeof planStepSchema>;

/**
 * Modèle choisi sur la landing (étape 21), facultatif : `null` quand le client le retire. Il
 * impose sa composition (adaptée au métier) ; l'IA ne rédige alors que les textes.
 */
export const modelStepSchema = z.object({ model: z.enum(SITE_MODEL_IDS).nullable() });
export type ModelStep = z.infer<typeof modelStepSchema>;

/** Réponses enregistrées (`Site.onboarding`) : chaque étape une fois validée. */
export const onboardingAnswersSchema = z.object({
  trade: tradeStepSchema.optional(),
  activity: activityStepSchema.optional(),
  /** Mentions légales (étape Activité), enregistrées à part : l'IA n'en a pas besoin. */
  legal: legalAnswersSchema.optional(),
  style: styleStepSchema.optional(),
  domain: domainStepSchema.optional(),
  plan: planStepSchema.optional(),
  /** Modèle de la landing ; une valeur inconnue (modèle retiré du catalogue) est ignorée. */
  model: modelStepSchema.optional().catch(undefined),
});
export type OnboardingAnswers = z.infer<typeof onboardingAnswersSchema>;

/** Réponses nécessaires à la mise en ligne. */
export const completeOnboardingSchema = z.object({
  trade: tradeStepSchema,
  activity: activityStepSchema,
  legal: legalAnswersSchema,
  style: styleStepSchema,
  domain: domainStepSchema,
  plan: planStepSchema,
  /** Modèle de la landing, gardé jusqu'à la mise en ligne (sinon Zod retirerait la clé). */
  model: modelStepSchema.optional().catch(undefined),
});
export type CompleteOnboarding = z.infer<typeof completeOnboardingSchema>;

/** Schéma de chaque étape enregistrable, par nom de clé de `OnboardingAnswers`. */
export const ONBOARDING_STEP_SCHEMAS = {
  trade: tradeStepSchema,
  activity: activityStepSchema,
  legal: legalAnswersSchema,
  style: styleStepSchema,
  domain: domainStepSchema,
  plan: planStepSchema,
  model: modelStepSchema,
} as const;
export type OnboardingAnswerKey = keyof typeof ONBOARDING_STEP_SCHEMAS;

// --- Copie rédigée par l'IA ----------------------------------------------------------

/**
 * Ce qui est transmis à l'IA : le métier et l'activité, sans téléphone ni mentions légales
 * (SIRET, dirigeant, adresse). Gardé avec la génération (`AiGeneration.input`).
 */
export const aiCopyInputSchema = z.object({
  trade: tradeStepSchema,
  activity: activityStepSchema.omit({ phone: true }),
});
export type AiCopyInput = z.infer<typeof aiCopyInputSchema>;

export function aiCopyInput(answers: { trade: TradeStep; activity: ActivityStep }): AiCopyInput {
  // Tout sauf le téléphone ; les champs absents restent absents (comparaison des générations).
  const { phone: _phone, ...activity } = answers.activity;
  return { trade: answers.trade, activity };
}

/**
 * Ce que l'IA rédige : uniquement des textes, bornés comme dans `siteContentSchema`. Aucun
 * champ de coordonnées ni de mentions légales.
 */
export const aiCopySchema = z.object({
  seo: z.object({ title: text(70), description: text(170) }),
  hero: z.object({
    badge: text(80),
    title: text(90),
    subtitle: text(220),
    /** Trois points forts courts sous le titre (étape 26). */
    highlights: z.array(text(40)).max(3).optional(),
  }),
  /** Titres des sections sans texte rédigé (étape 26). */
  titles: z.object({ services: text(60), gallery: text(60), reviews: text(60) }).optional(),
  /** Une description par service, dans l'ordre des services saisis. */
  services: z
    .array(z.object({ title: text(60), description: text(200) }))
    .min(1)
    .max(8),
  emergency: z.object({ title: text(80), text: text(300) }).optional(),
  area: z.object({ title: text(60), text: text(300) }).optional(),
  contact: z.object({ title: text(60), text: text(300) }),
  // Sections de l'étape 26, absentes des générations antérieures.
  about: z.object({ title: text(60), text: text(600) }).optional(),
  benefits: z
    .object({
      title: text(60),
      items: z
        .array(z.object({ title: text(40), text: text(160) }))
        .min(3)
        .max(4),
    })
    .optional(),
  process: z
    .object({
      title: text(60),
      steps: z
        .array(z.object({ title: text(50), text: text(200) }))
        .min(3)
        .max(5),
    })
    .optional(),
  faq: z
    .object({
      title: text(60),
      items: z
        .array(z.object({ question: text(120), answer: text(400) }))
        .min(4)
        .max(6),
    })
    .optional(),
  /**
   * Composition proposée (étape 20) ; absente des générations antérieures. Une composition
   * devenue invalide (schéma qui évolue) est ignorée sans perdre les textes.
   */
  composition: compositionSchema.optional().catch(undefined),
});
export type AiCopy = z.infer<typeof aiCopySchema>;

/** Sortie demandée au modèle : les textes et, obligatoirement, la composition. */
export const aiCopyOutputSchema = aiCopySchema.extend({
  composition: compositionSchema,
  hero: aiCopySchema.shape.hero.required(),
  titles: aiCopySchema.shape.titles.unwrap(),
  about: aiCopySchema.shape.about.unwrap(),
  benefits: aiCopySchema.shape.benefits.unwrap(),
  faq: aiCopySchema.shape.faq.unwrap(),
});

/**
 * Schéma transmis à l'API comme format de sortie : les mêmes textes, mais une composition
 * décrite sans union ni motif. L'API refuse un schéma trop gros (« compiled grammar is too
 * large ») : l'union des sections par disposition et le motif des adresses de page le
 * faisaient dépasser. Rien n'est perdu, `checkCopy` revalide tout avec `compositionSchema`.
 */
export const aiCopyWireSchema = aiCopyOutputSchema.extend({
  composition: z.object({
    style: z.enum(SITE_STYLES),
    hero: z.enum(SECTION_VARIANTS.hero),
    sections: z.array(z.object({ type: z.enum(COMPOSABLE_SECTIONS), variant: z.string() })),
    pages: z.array(
      z.object({
        slug: z.string(),
        title: z.string(),
        description: z.string(),
        sections: z.array(z.enum(COMPOSABLE_SECTIONS)),
      }),
    ),
  }),
});

/** Sections que l'IA doit rédiger pour ce métier (le déroulé dépend de la catégorie). */
export function requiredCopySections(trade: string): ('about' | 'benefits' | 'process' | 'faq')[] {
  const sections = tradeSections(trade);
  return (['about', 'benefits', 'process', 'faq'] as const).filter((type) =>
    sections.includes(type),
  );
}

// --- Construction du contenu -------------------------------------------------------

/** Données de l'entreprise (`business`), depuis la saisie uniquement. */
export function onboardingBusiness(
  activity: ActivityStep,
  legal: LegalAnswers,
  logo?: StyleStep['logo'],
): Business {
  return businessSchema.parse({
    name: activity.businessName,
    phone: activity.phone,
    address: { street: legal.street, postalCode: legal.postalCode, city: legal.city },
    hours: [],
    hoursNote: activity.emergency ? 'Urgences 7j/7' : undefined,
    logo,
    legal: {
      legalName: legal.legalName,
      legalForm: legal.legalForm,
      siret: legal.siret,
      director: legal.director,
      registration: legal.registration || undefined,
      mediator:
        legal.mediatorName && legal.mediatorUrl
          ? { name: legal.mediatorName, url: legal.mediatorUrl }
          : undefined,
    },
  });
}

const CTA: Readonly<Record<TradeDefinition['contactMode'], string>> = {
  quote: 'Demander un devis',
  appointment: 'Prendre rendez-vous',
  contact: 'Nous contacter',
};

/**
 * Textes par défaut, sans IA : repli quand la génération échoue, et base que la copie IA
 * remplace champ par champ.
 */
export function defaultCopy(trade: TradeStep, activity: ActivityStep, city: string): AiCopy {
  const definition = tradeDefinition(trade.trade);
  const noun = trade.trade === 'autre' ? (trade.customTrade ?? definition.noun) : definition.noun;
  return {
    seo: {
      title: `${activity.businessName}, ${noun} à ${city}`.slice(0, 70),
      description:
        `${capitalize(noun)} à ${city} : ${activity.services.join(', ')}. Contactez-nous.`.slice(
          0,
          170,
        ),
    },
    hero: {
      badge: activity.zone,
      title: `Votre ${noun} à ${city}`.slice(0, 90),
      subtitle: `${activity.services.join(', ')} : un interlocuteur unique, à votre écoute.`.slice(
        0,
        220,
      ),
    },
    services: activity.services.map((title) => ({
      title,
      description: `${title} : contactez-nous pour en parler.`.slice(0, 200),
    })),
    emergency: {
      title: 'Urgences 7j/7',
      text: `Nous intervenons 7 jours sur 7 : ${activity.zone}.`.slice(0, 300),
    },
    area: {
      title: 'Zone d’intervention',
      text: `Nous intervenons : ${activity.zone}.`.slice(0, 300),
    },
    contact: {
      title: definition.contactMode === 'appointment' ? 'Prendre rendez-vous' : 'Contact',
      text: 'Décrivez votre besoin : nous vous répondons rapidement.',
    },
  };
}

/**
 * Contenu du site à partir des réponses et de la copie (IA ou par défaut). Les titres des
 * services restent ceux saisis ; l'IA n'apporte que les descriptions. Le résultat est validé
 * par `siteContentSchema` (lève une erreur Zod sinon).
 */
export function buildOnboardingContent(
  answers: Pick<CompleteOnboarding, 'trade' | 'activity' | 'legal'> & {
    style?: StyleStep;
    model?: ModelStep;
  },
  copy: AiCopy | null,
  /** Adresse publique du stockage (`S3_PUBLIC_URL`) : sans elle, pas de photo d'ambiance. */
  options: { stockBaseUrl?: string } = {},
): SiteContent {
  const { trade, activity, legal } = answers;
  const definition = tradeDefinition(trade.trade);
  const city = legal.city;
  const base = defaultCopy(trade, activity, city);
  const written = copy ?? base;

  const sections = tradeSections(trade.trade).flatMap((type): SectionInput[] => {
    switch (type) {
      case 'hero':
        return [
          {
            id: ONBOARDING_SECTION_IDS.hero,
            type,
            enabled: true,
            badge: written.hero.badge,
            title: written.hero.title,
            subtitle: written.hero.subtitle,
            primaryCta: CTA[definition.contactMode],
            secondaryCta: 'Appeler maintenant',
            highlights: written.hero.highlights ?? [],
          },
        ];
      case 'services':
        return [
          {
            id: ONBOARDING_SECTION_IDS.services,
            type,
            enabled: true,
            title: written.titles?.services ?? 'Nos services',
            items: activity.services.map((title, index) => ({
              title,
              description:
                written.services[index]?.description ?? base.services[index]?.description ?? title,
            })),
          },
        ];
      case 'emergency': {
        const emergency = written.emergency ?? base.emergency;
        return emergency
          ? [
              {
                id: ONBOARDING_SECTION_IDS.emergency,
                type,
                enabled: activity.emergency,
                ...emergency,
              },
            ]
          : [];
      }
      case 'gallery':
        return [
          {
            id: ONBOARDING_SECTION_IDS.gallery,
            type,
            enabled: true,
            title: written.titles?.gallery ?? 'Nos réalisations',
            items: [],
          },
        ];
      case 'reviews':
        // Affichés par les sites seulement une fois des avis reliés (fiche Google, étape 13).
        return [
          {
            id: ONBOARDING_SECTION_IDS.reviews,
            type,
            enabled: true,
            title: written.titles?.reviews ?? 'Ils nous font confiance',
            items: [],
          },
        ];
      case 'area': {
        const area = written.area ?? base.area;
        return area
          ? [{ id: ONBOARDING_SECTION_IDS.area, type, enabled: true, ...area, cities: [city] }]
          : [];
      }
      case 'contact':
        return [{ id: ONBOARDING_SECTION_IDS.contact, type, enabled: true, ...written.contact }];
      case 'about': {
        // Sans IA : « ce qui vous distingue », tel que saisi. Rien à dire : pas de section.
        const about =
          written.about ??
          (activity.highlight ? { title: 'À propos', text: activity.highlight } : undefined);
        return about ? [{ id: ONBOARDING_SECTION_IDS.about, type, enabled: true, ...about }] : [];
      }
      // Jamais de texte générique : ces sections n'existent que rédigées (IA ou éditeur).
      case 'benefits':
        return written.benefits
          ? [{ id: ONBOARDING_SECTION_IDS.benefits, type, enabled: true, ...written.benefits }]
          : [];
      case 'process':
        return written.process
          ? [{ id: ONBOARDING_SECTION_IDS.process, type, enabled: true, ...written.process }]
          : [];
      case 'faq':
        return written.faq
          ? [{ id: ONBOARDING_SECTION_IDS.faq, type, enabled: true, ...written.faq }]
          : [];
      case 'legal':
        return [{ id: ONBOARDING_SECTION_IDS.legal, type, enabled: true }];
    }
  });

  placeAmbiancePhotos(sections, trade.trade, answers.style?.photos ?? 0, options.stockBaseUrl);

  return siteContentSchema.parse({
    version: SITE_CONTENT_VERSION,
    business: onboardingBusiness(activity, legal, answers.style?.logo),
    seo: written.seo,
    ...composeSections(
      trade.trade,
      sections,
      siteComposition(trade.trade, activity.emergency, copy?.composition, answers.model?.model),
    ),
  });
}

/**
 * Composition du site : celle de l'IA si elle est cohérente pour ce métier, sinon celle par
 * défaut de la catégorie. Ordre (l'en-tête en tête, les mentions légales à la fin, les
 * sections oubliées par l'IA dans l'ordre du métier), dispositions et pages. Les pages sont
 * gardées quelle que soit la formule : le rendu les ignore sans le droit multipage.
 */
export function siteComposition(
  trade: string,
  emergency: boolean,
  proposed: Composition | undefined,
  modelId?: string | null,
): Composition {
  // Modèle choisi sur la landing : sa composition, adaptée au métier, prime sur celle de l'IA.
  const model = siteModel(modelId);
  if (model) return modelComposition(model, trade, emergency);
  const allowed = composableSections(trade, emergency);
  const fallback = defaultComposition(trade, emergency);
  if (!proposed || compositionIssues(proposed, allowed).length) return fallback;
  // Style conseillé par l'IA : seulement un style proposé de la formule Essentiel (un style Pro
  // présélectionné imposerait sa formule sans que le client l'ait choisi).
  const essential =
    OFFERED_SITE_STYLES.includes(proposed.style) && styleAllowed(proposed.style, null);
  return essential ? proposed : { ...proposed, style: fallback.style };
}

function composeSections(
  trade: string,
  sections: SectionInput[],
  composition: Composition,
): { sections: SectionInput[]; pages: SitePage[] } {
  const byType = new Map(sections.map((section) => [section.type, section]));
  const chosen = composition.sections.filter((choice) => byType.has(choice.type));
  const rest = sections.filter(
    (section) =>
      section.type !== 'hero' &&
      section.type !== 'legal' &&
      !chosen.some((choice) => choice.type === section.type),
  );
  const variantOf = (section: SectionInput): string | undefined => {
    if (section.type === 'hero') return composition.hero;
    if (section.type === 'legal') return undefined;
    return (
      chosen.find((choice) => choice.type === section.type)?.variant ??
      defaultVariant(trade, section.type)
    );
  };
  // Sections du métier oubliées par la composition : avant le contact (qui reste l'appel
  // final de la page), sinon à la fin.
  const chosenSections = chosen.map((choice) => byType.get(choice.type));
  const contactAt = chosen.findIndex((choice) => choice.type === 'contact');
  const body =
    contactAt < 0
      ? [...chosenSections, ...rest]
      : [...chosenSections.slice(0, contactAt), ...rest, ...chosenSections.slice(contactAt)];
  const ordered = [byType.get('hero'), ...body, byType.get('legal')].filter(
    (section): section is SectionInput => !!section,
  );
  const ids = new Set(ordered.map((section) => section.id));
  return {
    sections: ordered.map(
      (section) => ({ ...section, variant: variantOf(section) }) as SectionInput,
    ),
    pages: composition.pages
      .map((page) => ({
        ...page,
        sections: page.sections
          .map((type) => ONBOARDING_SECTION_IDS[type])
          .filter((id) => ids.has(id)),
      }))
      .filter((page) => page.sections.length > 0),
  };
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/**
 * Étape atteinte (1 à 5) d'après les réponses enregistrées : la première étape dont il manque
 * une réponse. La mise en ligne passe ensuite à 6 (Succès).
 */
export function reachedStep(answers: OnboardingAnswers): number {
  if (!answers.trade) return 1;
  if (!answers.activity || !answers.legal) return 2;
  if (!answers.style) return 3;
  if (!answers.domain) return 4;
  return 5;
}

/**
 * Formule effective d'un site (droits), pour l'API et le worker : celle de l'abonnement. La
 * formule choisie à l'inscription (`Site.onboarding`, écrite par l'utilisateur) ne compte que
 * si le paiement n'est pas configuré (développement, démo) : jamais de droits sans payer.
 */
export function sitePlan(
  site: {
    onboarding: unknown;
    subscription: { plan: PlanId; status: SubscriptionStatus } | null;
  },
  billingEnabled: boolean,
): PlanId | null {
  if (billingEnabled) return effectivePlan(site.subscription, null);
  const chosen = planStepSchema.safeParse((site.onboarding as { plan?: unknown } | null)?.plan);
  return effectivePlan(site.subscription, chosen.success ? chosen.data.plan : null);
}

/**
 * Photos d'ambiance choisies à l'étape Style : la première dans l'en-tête, les suivantes sur
 * les services, dans l'ordre de la banque du métier. Exactement `count` photos quand il y a
 * assez d'emplacements (en-tête et services), jamais dans la galerie.
 */
function placeAmbiancePhotos(
  sections: SectionInput[],
  trade: string,
  count: number,
  stockBaseUrl: string | undefined,
): void {
  if (!count || !stockBaseUrl) return;
  const bank = (STOCK_IMAGES[trade as TradeId] ?? []).slice(0, count);
  const photos = bank.map((image) => stockMedia(stockBaseUrl, image));
  let next = 0;
  for (const section of sections) {
    if (section.type === 'hero' && photos[next]) section.image = photos[next++];
  }
  for (const section of sections) {
    if (section.type !== 'services') continue;
    for (const item of section.items) if (photos[next]) item.image = photos[next++];
  }
}
