import {
  activityStepSchema,
  buildOnboardingContent,
  defaultCopy,
  legalAnswersSchema,
} from './onboarding';
import type { AiCopy } from './onboarding';
import type { Business, SiteContent } from './site-content.schema';
import type { SiteModel, SiteModelId } from './models';
import { tradeDefinition } from './trades';

/**
 * Contenu du site d'exemple d'un modèle (`modele-<id>.<domaine>`), construit comme un vrai site
 * à l'inscription : textes par défaut du métier, composition du modèle, entreprise fictive.
 */
export function modelSampleContent(
  model: SiteModel,
  /** Stockage public : le site d'exemple montre 6 photos de la banque du métier. */
  stockBaseUrl?: string,
): SiteContent {
  const { trade, name, city } = model.sample;
  const definition = tradeDefinition(trade);
  const activity = activityStepSchema.parse({
    businessName: name,
    phone: '02 00 00 00 00',
    zone: `${city} et alentours`,
    services: definition.services.slice(0, 4),
    emergency: definition.emergency,
  });
  const legal = legalAnswersSchema.parse({
    // SIRET fictif (clé de Luhn valide, numéro jamais attribué : que des zéros).
    siret: '000 000 000 00000',
    legalName: `${name} (entreprise fictive)`,
    legalForm: 'EI',
    director: 'Exemple',
    street: '1 place de l’Exemple',
    postalCode: '00000',
    city,
  });
  const base = defaultCopy({ trade }, activity, city);
  const sample = SAMPLE_COPY[model.id as SiteModelId];
  const copy: AiCopy = {
    ...base,
    seo: { ...base.seo, description: sample.statement },
    hero: sample.hero,
    services: base.services.map((service, index) => ({
      ...service,
      description: sample.services[index] ?? service.description,
    })),
    contact: { ...base.contact, text: sample.contact },
  };
  const content = buildOnboardingContent(
    {
      trade: { trade },
      activity,
      legal,
      model: { model: model.id as SiteModelId },
      style: {
        style: model.composition.style,
        primaryColor: model.primaryColor,
        font: model.font,
        photos: 6,
      },
    },
    copy,
    { stockBaseUrl },
  );
  return { ...content, business: { ...content.business, hours: sample.hours } };
}

interface SampleCopy {
  hero: AiCopy['hero'];
  /** Une description par service du métier, dans l'ordre. */
  services: readonly string[];
  /** Présentation de l'entreprise (description SEO, reprise en introduction). */
  statement: string;
  contact: string;
  hours: Business['hours'];
}

const WEEK: Business['hours'] = [
  { days: ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'], opens: '08:00', closes: '18:30' },
];
const SALON: Business['hours'] = [
  { days: ['TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'], opens: '09:30', closes: '19:00' },
  { days: ['SATURDAY'], opens: '09:00', closes: '17:00' },
];

/**
 * Textes des sites d'exemple, écrits à la main pour chaque modèle : ils montrent ce que donne
 * un site rédigé (par l'IA ou le client), pas les textes de secours. Entreprises fictives.
 */
const SAMPLE_COPY: Readonly<Record<SiteModelId, SampleCopy>> = {
  socle: {
    hero: {
      badge: 'Tours et 30 km autour',
      title: 'Votre plombier à Tours, sur place en moins de deux heures',
      subtitle:
        'Fuite, panne de chauffe-eau ou salle de bain à refaire : un artisan qualifié, un devis clair avant de commencer, un chantier rendu propre.',
    },
    services: [
      'Recherche de fuite, débouchage, robinetterie : nous intervenons vite et réparons durablement.',
      'Remplacement et entretien de chauffe-eau électriques et thermodynamiques, toutes marques.',
      'Rénovation complète, douche à l’italienne, mise aux normes : un seul interlocuteur du début à la fin.',
    ],
    statement:
      'Artisan plombier installé à Tours depuis 2009, nous intervenons chez les particuliers et les professionnels, avec un devis détaillé avant chaque intervention.',
    contact: 'Une fuite, un projet ? Décrivez-nous la situation : nous vous rappelons dans l’heure.',
    hours: WEEK,
  },
  eclat: {
    hero: {
      badge: 'Nantes, quartier Graslin',
      title: 'Des cheveux qui vous ressemblent',
      subtitle:
        'Coupe, couleur et soins sur mesure, dans un salon lumineux où l’on prend le temps de vous écouter.',
    },
    services: [
      'Un diagnostic, une coupe pensée pour votre visage et votre quotidien, un brushing qui tient.',
      'Balayage, ombré, couleur végétale : des nuances naturelles, travaillées à la main.',
      'Rituels profonds et masques adaptés à votre nature de cheveux, pour retrouver éclat et souplesse.',
    ],
    statement:
      'Salon de coiffure indépendant au cœur de Nantes, Camille et son équipe imaginent des coupes et des couleurs faciles à vivre.',
    contact: 'Réservez votre moment : nous vous confirmons votre rendez-vous dans la journée.',
    hours: SALON,
  },
  clair: {
    hero: {
      badge: 'Rennes centre, cabinet accessible',
      title: 'Soulager, comprendre, prévenir',
      subtitle:
        'Une ostéopathie douce et attentive, pour les adultes, les nourrissons et les futures mamans.',
    },
    services: [
      'Douleurs de dos, de nuque ou d’articulations, tensions liées au stress ou au sport.',
      'Des techniques très douces, adaptées aux tout-petits et à leur développement.',
      'Un accompagnement pendant la grossesse et après l’accouchement, en toute sécurité.',
    ],
    statement:
      'Ostéopathe diplômée, installée à Rennes, je reçois en cabinet sur rendez-vous et prends le temps de comprendre l’origine de vos douleurs.',
    contact: 'Indiquez vos disponibilités : je vous propose un créneau rapidement.',
    hours: WEEK,
  },
  editorial: {
    hero: {
      badge: 'Lyon et Métropole',
      title: 'L’informatique qui fonctionne, simplement',
      subtitle:
        'Dépannage, installation et sauvegarde pour les particuliers et les petites entreprises, avec des explications claires et sans jargon.',
    },
    services: [
      'Ordinateur lent, virus, panne : diagnostic et réparation chez vous, le jour même si possible.',
      'Wi-Fi, imprimantes, postes de travail : un réseau fiable, installé et documenté.',
      'Disque endommagé ou fichiers effacés : nous récupérons ce qui peut l’être, en toute confidentialité.',
    ],
    statement:
      'Depuis dix ans, Mercier Informatique accompagne les foyers et les TPE lyonnaises avec un principe : un devis clair et des solutions qui durent.',
    contact: 'Expliquez-nous votre problème : nous vous répondons sous deux heures ouvrées.',
    hours: WEEK,
  },
  noir: {
    hero: {
      badge: 'Atelier à Angers',
      title: 'Le bois, travaillé sur mesure',
      subtitle:
        'Menuiseries, agencements et escaliers dessinés et fabriqués dans notre atelier, posés par nos soins.',
    },
    services: [
      'Fenêtres et portes en bois ou mixtes, isolantes et durables, fabriquées à vos cotes.',
      'Cuisines, bibliothèques, dressings : des rangements pensés pour votre espace, au millimètre.',
      'Escaliers droits, quart tournant ou suspendus, en chêne, frêne ou hêtre massif.',
    ],
    statement:
      'Atelier de menuiserie fondé à Angers, nous dessinons, fabriquons et posons chaque pièce, du premier croquis à la finition.',
    contact: 'Parlez-nous de votre projet : nous passons prendre les mesures et vous remettons un devis.',
    hours: WEEK,
  },
  bistrot: {
    hero: {
      badge: 'Lyon, Croix-Rousse',
      title: 'Cuisine de saison, au comptoir comme en salle',
      subtitle:
        'Des produits du marché, une carte courte qui change chaque semaine, et des vins de vignerons.',
    },
    services: [
      'Une formule entrée, plat, dessert renouvelée chaque semaine, servie en moins d’une heure.',
      'Une carte plus gourmande le soir, des assiettes à partager et une belle sélection de vins.',
      'La salle entière pour vos repas de famille ou d’entreprise, jusqu’à quarante couverts.',
    ],
    statement:
      'Le Petit Comptoir, c’est une cuisine de bistrot généreuse, faite maison chaque jour avec des producteurs de la région.',
    contact: 'Une table, une privatisation ? Écrivez-nous, nous vous répondons rapidement.',
    hours: [
      { days: ['TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'], opens: '12:00', closes: '22:30' },
    ],
  },
  prestige: {
    hero: {
      badge: 'Bordeaux, Triangle d’or',
      title: 'Le geste juste, depuis toujours',
      subtitle:
        'Coupe, barbe et rasage à l’ancienne dans un salon feutré, où chaque détail compte.',
    },
    services: [
      'Une coupe dessinée aux ciseaux et à la tondeuse, adaptée à votre visage et à votre style.',
      'Une barbe sculptée, des contours nets, une serviette chaude et des huiles choisies.',
      'Le rituel complet au coupe-chou : serviettes chaudes, mousse à l’ancienne, baume apaisant.',
    ],
    statement:
      'Maison Auguste perpétue l’art du barbier avec des gestes précis, des produits d’exception et le temps qu’il faut pour chaque client.',
    contact: 'Réservez votre fauteuil : nous vous confirmons votre rendez-vous personnellement.',
    hours: SALON,
  },
  galerie: {
    hero: {
      badge: 'Bordeaux, partout en France',
      title: 'Des images vraies, qui traversent le temps',
      subtitle:
        'Mariages, portraits et images d’entreprise : une écriture photographique sincère et lumineuse.',
    },
    services: [
      'Un reportage discret de la préparation à la soirée, pour revivre chaque émotion.',
      'Portraits individuels, en famille ou de couple, en studio ou en lumière naturelle.',
      'Portraits d’équipe, locaux et savoir-faire : des images qui racontent votre entreprise.',
    ],
    statement:
      'Photographe depuis douze ans, je saisis l’instant avec délicatesse, sans poses forcées, pour des images que l’on regarde encore dans vingt ans.',
    contact: 'Parlez-moi de votre projet et de la date : je vous envoie une proposition personnalisée.',
    hours: WEEK,
  },
  horizon: {
    hero: {
      badge: 'Marseille, studio et à domicile',
      title: 'Plus fort, chaque semaine',
      subtitle:
        'Un coaching sportif exigeant et bienveillant, construit autour de vos objectifs et de votre emploi du temps.',
    },
    services: [
      'Un programme 100 % personnalisé, un suivi précis de vos progrès, des séances qui vous dépassent.',
      'Reprendre le sport en douceur, retrouver du souffle et de l’énergie, sans blessure.',
      'Des séances en petit groupe, motivantes et encadrées, au studio ou en plein air.',
    ],
    statement:
      'Move Studio, c’est une équipe de coachs diplômés qui vous accompagne pour transformer durablement votre forme, à votre rythme.',
    contact: 'Réservez votre première séance : nous faisons ensemble le point sur vos objectifs.',
    hours: [
      { days: ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'], opens: '07:00', closes: '21:00' },
      { days: ['SATURDAY'], opens: '08:00', closes: '13:00' },
    ],
  },
};
