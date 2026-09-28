import type { SectionType } from './site-content.schema';

/**
 * Catalogue des métiers de l'onboarding (maquette Onb1Metier) : libellé, catégorie, sections
 * par défaut. Source unique pour le dashboard (choix du métier), l'API (validation) et le
 * worker. Les consignes de rédaction de l'IA restent côté serveur (worker).
 */

export const TRADE_CATEGORIES = [
  { id: 'batiment', label: 'Bâtiment' },
  { id: 'beaute', label: 'Beauté et bien-être' },
  { id: 'sante', label: 'Santé' },
  { id: 'sport', label: 'Sport' },
  { id: 'commerce', label: 'Commerce' },
  { id: 'restauration', label: 'Restauration' },
  { id: 'services', label: 'Services' },
] as const;
export type TradeCategory = (typeof TRADE_CATEGORIES)[number]['id'];

/** Couleur de la vignette du métier (maquette Onb1Metier). */
export type TradeTint = 'blue' | 'amber' | 'red' | 'violet' | 'green' | 'neutral';

/** Façon dont le client prend contact : oriente les boutons d'appel et les textes. */
export type TradeContactMode = 'quote' | 'appointment' | 'contact';

export interface TradeDefinition {
  label: string;
  category: TradeCategory;
  /** Sous-titre de la vignette (« Urgences, devis, zone d'intervention »). */
  tagline: string;
  /** Icône lucide (nom Angular : `lucideWrench`). */
  icon: string;
  tint: TradeTint;
  /** Type schema.org (données structurées). */
  schemaOrgType: string;
  /** Nom du métier dans une phrase (« plombier », « salon de coiffure »). */
  noun: string;
  contactMode: TradeContactMode;
  /** L'artisan se déplace chez ses clients : section « Zone d'intervention ». */
  mobile: boolean;
  /** Le métier propose souvent des urgences : question posée à l'onboarding. */
  emergency: boolean;
  /** Réalisations en photos pertinentes pour ce métier. */
  gallery: boolean;
  /** Services proposés par défaut (modifiables à l'onboarding). */
  services: readonly string[];
}

export const TRADES = {
  plombier: {
    label: 'Plombier',
    category: 'batiment',
    tagline: 'Urgences, devis, zone d’intervention',
    icon: 'lucideWrench',
    tint: 'blue',
    schemaOrgType: 'Plumber',
    noun: 'plombier',
    contactMode: 'quote',
    mobile: true,
    emergency: true,
    gallery: true,
    services: ['Dépannage et fuites', 'Chauffe-eau', 'Salle de bain'],
  },
  electricien: {
    label: 'Électricien',
    category: 'batiment',
    tagline: 'Dépannage, certifications',
    icon: 'lucideZap',
    tint: 'amber',
    schemaOrgType: 'Electrician',
    noun: 'électricien',
    contactMode: 'quote',
    mobile: true,
    emergency: true,
    gallery: true,
    services: ['Dépannage électrique', 'Mise aux normes', 'Tableau électrique'],
  },
  chauffagiste: {
    label: 'Chauffagiste',
    category: 'batiment',
    tagline: 'Entretien, contrats annuels',
    icon: 'lucideClock',
    tint: 'red',
    schemaOrgType: 'HVACBusiness',
    noun: 'chauffagiste',
    contactMode: 'quote',
    mobile: true,
    emergency: true,
    gallery: false,
    services: ['Entretien de chaudière', 'Pompe à chaleur', 'Dépannage chauffage'],
  },
  menuisier: {
    label: 'Menuisier',
    category: 'batiment',
    tagline: 'Réalisations, sur-mesure',
    icon: 'lucidePanelsTopLeft',
    tint: 'violet',
    schemaOrgType: 'HomeAndConstructionBusiness',
    noun: 'menuisier',
    contactMode: 'quote',
    mobile: true,
    emergency: false,
    gallery: true,
    services: ['Fenêtres et portes', 'Agencement sur-mesure', 'Escaliers'],
  },
  peintre: {
    label: 'Peintre',
    category: 'batiment',
    tagline: 'Avant et après, devis',
    icon: 'lucidePalette',
    tint: 'green',
    schemaOrgType: 'HousePainter',
    noun: 'peintre en bâtiment',
    contactMode: 'quote',
    mobile: true,
    emergency: false,
    gallery: true,
    services: ['Peinture intérieure', 'Ravalement de façade', 'Papier peint'],
  },
  paysagiste: {
    label: 'Paysagiste',
    category: 'batiment',
    tagline: 'Saisons, entretien',
    icon: 'lucideMapPin',
    tint: 'green',
    schemaOrgType: 'LandscapingBusiness',
    noun: 'paysagiste',
    contactMode: 'quote',
    mobile: true,
    emergency: false,
    gallery: true,
    services: ['Création de jardin', 'Entretien des espaces verts', 'Taille et élagage'],
  },
  coiffeur: {
    label: 'Coiffeur',
    category: 'beaute',
    tagline: 'Rendez-vous, tarifs',
    icon: 'lucideSmile',
    tint: 'violet',
    schemaOrgType: 'HairSalon',
    noun: 'salon de coiffure',
    contactMode: 'appointment',
    mobile: false,
    emergency: false,
    gallery: true,
    services: ['Coupe et brushing', 'Coloration', 'Soins du cheveu'],
  },
  estheticienne: {
    label: 'Esthéticienne',
    category: 'beaute',
    tagline: 'Soins, cartes cadeaux',
    icon: 'lucideStar',
    tint: 'red',
    schemaOrgType: 'BeautySalon',
    noun: 'institut de beauté',
    contactMode: 'appointment',
    mobile: false,
    emergency: false,
    gallery: false,
    services: ['Soins du visage', 'Épilation', 'Manucure'],
  },
  kinesitherapeute: {
    label: 'Kinésithérapeute',
    category: 'sante',
    tagline: 'Doctolib, spécialités',
    icon: 'lucideUsers',
    tint: 'blue',
    schemaOrgType: 'Physiotherapy',
    noun: 'kinésithérapeute',
    contactMode: 'appointment',
    mobile: false,
    emergency: false,
    gallery: false,
    services: ['Rééducation', 'Kinésithérapie du sport', 'Drainage lymphatique'],
  },
  osteopathe: {
    label: 'Ostéopathe',
    category: 'sante',
    tagline: 'Rendez-vous, tarifs',
    icon: 'lucideShieldCheck',
    tint: 'green',
    schemaOrgType: 'MedicalBusiness',
    noun: 'ostéopathe',
    contactMode: 'appointment',
    mobile: false,
    emergency: false,
    gallery: false,
    services: ['Ostéopathie adulte', 'Nourrissons et enfants', 'Femmes enceintes'],
  },
  coach: {
    label: 'Coach sportif',
    category: 'sport',
    tagline: 'Créneaux, formules',
    icon: 'lucideTrendingUp',
    tint: 'amber',
    schemaOrgType: 'SportsActivityLocation',
    noun: 'coach sportif',
    contactMode: 'appointment',
    mobile: true,
    emergency: false,
    gallery: false,
    services: ['Coaching individuel', 'Remise en forme', 'Cours collectifs'],
  },
  photographe: {
    label: 'Photographe',
    category: 'services',
    tagline: 'Galerie, packs',
    icon: 'lucideImage',
    tint: 'neutral',
    schemaOrgType: 'ProfessionalService',
    noun: 'photographe',
    contactMode: 'quote',
    mobile: true,
    emergency: false,
    gallery: true,
    services: ['Mariages', 'Portraits', 'Photos d’entreprise'],
  },
  fleuriste: {
    label: 'Fleuriste',
    category: 'commerce',
    tagline: 'Bouquets, événements',
    icon: 'lucideFlower2',
    tint: 'red',
    schemaOrgType: 'Florist',
    noun: 'fleuriste',
    contactMode: 'contact',
    mobile: false,
    emergency: false,
    gallery: true,
    services: ['Bouquets', 'Mariages et événements', 'Plantes'],
  },
  restaurant: {
    label: 'Restaurant',
    category: 'restauration',
    tagline: 'Menu, réservations',
    icon: 'lucideUtensils',
    tint: 'amber',
    schemaOrgType: 'Restaurant',
    noun: 'restaurant',
    contactMode: 'contact',
    mobile: false,
    emergency: false,
    gallery: true,
    services: ['Déjeuner', 'Dîner', 'Privatisation'],
  },
  autre: {
    label: 'Autre métier',
    category: 'services',
    tagline: 'Décrivez votre activité',
    icon: 'lucideSparkles',
    tint: 'neutral',
    schemaOrgType: 'LocalBusiness',
    noun: 'professionnel',
    contactMode: 'contact',
    mobile: false,
    emergency: false,
    gallery: true,
    services: [],
  },
} as const satisfies Record<string, TradeDefinition>;

export type TradeId = keyof typeof TRADES;
export const TRADE_IDS = Object.keys(TRADES) as [TradeId, ...TradeId[]];

export function isTradeId(value: string): value is TradeId {
  return Object.hasOwn(TRADES, value);
}

/** Définition d'un métier ; celle d'« Autre métier » pour un identifiant inconnu. */
export function tradeDefinition(trade: string): TradeDefinition {
  return isTradeId(trade) ? TRADES[trade] : TRADES.autre;
}

/** Sections du site d'un métier, dans l'ordre d'affichage. */
export function tradeSections(trade: string): SectionType[] {
  const definition = tradeDefinition(trade);
  return [
    'hero',
    'services',
    ...(definition.emergency ? (['emergency'] as const) : []),
    ...(definition.gallery ? (['gallery'] as const) : []),
    'reviews',
    ...(definition.mobile ? (['area'] as const) : []),
    'contact',
    'legal',
  ];
}
