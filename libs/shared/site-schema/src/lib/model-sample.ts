import {
  activityStepSchema,
  buildOnboardingContent,
  defaultCopy,
  legalAnswersSchema,
} from './onboarding';
import type { AiCopy } from './onboarding';
import type { Business, CityPage, SiteContent } from './site-content.schema';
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
    about: sample.about,
    benefits: sample.benefits,
    process: sample.process,
    faq: sample.faq,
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
  const cities = SAMPLE_CITIES[model.id as SiteModelId] ?? [];
  return {
    ...content,
    business: { ...content.business, hours: sample.hours },
    // Modèles Premium : la zone liste les villes qui ont leur page (liens de la section).
    sections: content.sections.map((section) =>
      section.type === 'area' && cities.length
        ? { ...section, cities: [city, ...cities.map((page) => page.city)] }
        : section,
    ),
    cityPages: cities,
  };
}

/** Pages par ville des sites d'exemple Premium (la fonctionnalité de la formule). */
const SAMPLE_CITIES: Partial<Record<SiteModelId, CityPage[]>> = {
  prestige: [
    {
      slug: 'merignac',
      city: 'Mérignac',
      title: 'Barbier à Mérignac : le rituel Maison Auguste',
      intro:
        'Beaucoup de nos clients viennent de Mérignac pour retrouver un barbier qui prend son temps. Coupe aux ciseaux, barbe sculptée, serviettes chaudes : chaque rendez-vous suit le même rituel, sans précipitation.\n\nRéservez votre fauteuil en quelques secondes et profitez d’un moment rien qu’à vous, à deux pas de Mérignac.',
      seo: {
        title: 'Barbier à Mérignac | Maison Auguste',
        description:
          'Coupe homme, taille de barbe et rasage traditionnel pour les clients de Mérignac. Réservez votre fauteuil chez Maison Auguste.',
      },
    },
    {
      slug: 'pessac',
      city: 'Pessac',
      title: 'Rasage traditionnel et barbe pour les habitants de Pessac',
      intro:
        'Vous habitez Pessac et cherchez un rasage au coupe-chou fait dans les règles ? Notre salon perpétue les gestes du barbier : mousse montée au blaireau, lame affûtée, baume apaisant.\n\nNous conseillons aussi la forme de barbe qui vous va, et l’entretien à faire chez vous entre deux visites.',
      seo: {
        title: 'Barbier pour Pessac | Maison Auguste',
        description:
          'Rasage au coupe-chou, barbe et coupe homme pour les habitants de Pessac, dans un salon feutré. Prenez rendez-vous.',
      },
    },
  ],
  galerie: [
    {
      slug: 'arcachon',
      city: 'Arcachon',
      title: 'Photographe de mariage à Arcachon',
      intro:
        'Le bassin offre une lumière douce que j’aime travailler, du matin au coucher du soleil. Pour votre mariage à Arcachon, je vous suis discrètement, de la préparation à la soirée, sans poses imposées.\n\nNous préparons ensemble le déroulé de la journée pour ne manquer aucun moment, puis je vous livre une galerie complète, retouchée avec soin.',
      seo: {
        title: 'Photographe de mariage à Arcachon | Studio Lumen',
        description:
          'Reportage de mariage à Arcachon : des images naturelles et lumineuses, de la préparation à la soirée.',
      },
    },
    {
      slug: 'libourne',
      city: 'Libourne',
      title: 'Portraits et photos d’entreprise à Libourne',
      intro:
        'Commerçants, artisans et équipes de Libourne : une belle image change la façon dont vos clients vous perçoivent. Je viens sur place pour photographier vos locaux, vos gestes et vos visages.\n\nLes particuliers peuvent aussi réserver une séance portrait, en extérieur ou chez eux, pour des images simples et sincères.',
      seo: {
        title: 'Photographe à Libourne | Studio Lumen',
        description:
          'Portraits et photos d’entreprise à Libourne : séances sur place, en lumière naturelle, pour particuliers et professionnels.',
      },
    },
  ],
  horizon: [
    {
      slug: 'aix-en-provence',
      city: 'Aix-en-Provence',
      title: 'Coach sportif à Aix-en-Provence, à domicile ou en plein air',
      intro:
        'À Aix-en-Provence, nos coachs viennent à vous : chez vous, au parc ou sur votre lieu de travail. Chaque séance part de vos objectifs, qu’il s’agisse de perdre du poids, de gagner en force ou de reprendre en douceur.\n\nVotre programme évolue chaque semaine avec vos progrès, et vous gardez le même coach du début à la fin.',
      seo: {
        title: 'Coach sportif à Aix-en-Provence | Move Studio',
        description:
          'Coaching sportif personnalisé à Aix-en-Provence, à domicile ou en extérieur. Réservez votre première séance.',
      },
    },
    {
      slug: 'aubagne',
      city: 'Aubagne',
      title: 'Remise en forme et cours collectifs pour Aubagne',
      intro:
        'Envie de bouger avec d’autres ? Les habitants d’Aubagne nous rejoignent pour des séances en petit groupe, motivantes et encadrées, adaptées à tous les niveaux.\n\nPour un suivi plus précis, le coaching individuel vous fait progresser à votre rythme, avec un programme construit pour vous.',
      seo: {
        title: 'Coach sportif pour Aubagne | Move Studio',
        description:
          'Cours collectifs et coaching individuel pour les habitants d’Aubagne : retrouvez la forme, à votre rythme.',
      },
    },
  ],
};

interface SampleCopy {
  hero: AiCopy['hero'];
  /** Une description par service du métier, dans l'ordre. */
  services: readonly string[];
  /** Présentation de l'entreprise (description SEO, reprise en introduction). */
  statement: string;
  contact: string;
  about: NonNullable<AiCopy['about']>;
  benefits: NonNullable<AiCopy['benefits']>;
  /** Seulement pour les métiers qui ont un déroulé (`tradeSections`). */
  process?: AiCopy['process'];
  faq: NonNullable<AiCopy['faq']>;
  hours: Business['hours'];
}

const WEEK: Business['hours'] = [
  {
    days: ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'],
    opens: '08:00',
    closes: '18:30',
  },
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
    contact:
      'Une fuite, un projet ? Décrivez-nous la situation : nous vous rappelons dans l’heure.',
    about: {
      title: 'Un artisan de Tours, depuis 2009',
      text: 'Plomberie Morel est une entreprise artisanale installée à Tours depuis 2009. Nous intervenons chez les particuliers comme chez les professionnels, pour un dépannage ou pour un chantier complet.\n\nNotre façon de travailler tient en trois points : un devis détaillé avant de commencer, des explications claires, et un chantier rendu propre.',
    },
    benefits: {
      title: 'Pourquoi nous appeler',
      items: [
        {
          title: 'Un devis avant de commencer',
          text: 'Vous connaissez le prix avant toute intervention, sans mauvaise surprise.',
        },
        {
          title: 'Un chantier rendu propre',
          text: 'Sols protégés et lieux nettoyés avant notre départ.',
        },
        {
          title: 'Un seul interlocuteur',
          text: 'La même équipe du premier appel à la fin des travaux.',
        },
      ],
    },
    process: {
      title: 'Comment se passe une intervention',
      steps: [
        {
          title: 'Vous décrivez la situation',
          text: 'Par téléphone ou avec le formulaire, photos bienvenues.',
        },
        {
          title: 'Nous chiffrons',
          text: 'Vous recevez un devis détaillé, à valider avant le début.',
        },
        {
          title: 'Nous intervenons',
          text: 'Réparation, vérification, puis explication de ce qui a été fait.',
        },
      ],
    },
    faq: {
      title: 'Questions fréquentes',
      items: [
        {
          question: 'Le devis est-il payant ?',
          answer: 'Non. Il est gratuit et remis avant chaque intervention.',
        },
        {
          question: 'Que faire en attendant en cas de fuite ?',
          answer:
            'Coupez l’arrivée d’eau au compteur, puis appelez-nous : nous vous guidons au téléphone.',
        },
        {
          question: 'Intervenez-vous chez les professionnels ?',
          answer: 'Oui, commerces, bureaux et copropriétés font partie de nos clients.',
        },
        { question: 'Jusqu’où vous déplacez-vous ?', answer: 'À Tours et dans un rayon de 30 km.' },
      ],
    },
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
    about: {
      title: 'Le salon',
      text: 'Salon Camille est un salon de coiffure indépendant, au cœur du quartier Graslin à Nantes. Camille et son équipe y imaginent des coupes et des couleurs faciles à vivre.\n\nChaque rendez-vous commence par un échange : vos habitudes, le temps que vous consacrez à vos cheveux, l’effet que vous recherchez.',
    },
    benefits: {
      title: 'Ce qui change tout',
      items: [
        {
          title: 'Un vrai diagnostic',
          text: 'On regarde vos cheveux et votre quotidien avant de sortir les ciseaux.',
        },
        {
          title: 'Des couleurs travaillées à la main',
          text: 'Des nuances naturelles, posées mèche après mèche.',
        },
        {
          title: 'Du temps pour vous',
          text: 'Un rendez-vous sans précipitation, dans un salon lumineux.',
        },
      ],
    },
    faq: {
      title: 'Questions fréquentes',
      items: [
        {
          question: 'Comment prendre rendez-vous ?',
          answer:
            'Avec le formulaire de cette page ou par téléphone : nous confirmons dans la journée.',
        },
        {
          question: 'Faut-il un rendez-vous avant une première couleur ?',
          answer: 'Oui, un court échange au salon permet de choisir la nuance et la technique.',
        },
        {
          question: 'Comment entretenir ma couleur ?',
          answer: 'Nous vous indiquons les soins adaptés à vos cheveux en fin de rendez-vous.',
        },
        {
          question: 'Coiffez-vous pour les mariages ?',
          answer: 'Oui, avec un essai au salon avant le jour J.',
        },
      ],
    },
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
    about: {
      title: 'Le cabinet',
      text: 'Le cabinet Durieux est situé dans le centre de Rennes. Il est accessible aux poussettes et aux personnes à mobilité réduite, et reçoit sur rendez-vous.\n\nChaque consultation commence par un temps d’échange, pour comprendre votre demande avant tout geste.',
    },
    benefits: {
      title: 'Votre consultation',
      items: [
        {
          title: 'Un temps d’écoute',
          text: 'La séance débute par un échange sur votre demande et vos antécédents.',
        },
        {
          title: 'Des techniques douces',
          text: 'Adaptées à l’âge et à la situation de chaque patient.',
        },
        { title: 'Un cabinet accessible', text: 'En centre-ville, de plain-pied.' },
      ],
    },
    process: {
      title: 'Votre première consultation',
      steps: [
        {
          title: 'Vous prenez rendez-vous',
          text: 'Par téléphone ou avec le formulaire, en indiquant vos disponibilités.',
        },
        {
          title: 'Nous échangeons',
          text: 'Motif de la consultation, antécédents, examens éventuels.',
        },
        {
          title: 'La séance',
          text: 'Des techniques manuelles douces, puis des conseils pour la suite.',
        },
      ],
    },
    faq: {
      title: 'Questions fréquentes',
      items: [
        {
          question: 'Comment se déroule une consultation ?',
          answer: 'Un échange, un examen, puis le traitement manuel et quelques conseils.',
        },
        {
          question: 'Quelle tenue prévoir ?',
          answer: 'Une tenue souple dans laquelle vous êtes à l’aise.',
        },
        {
          question: 'Recevez-vous les nourrissons ?',
          answer: 'Oui, avec des techniques adaptées aux tout-petits.',
        },
        {
          question: 'Que faut-il apporter ?',
          answer: 'Vos examens récents et comptes rendus, si vous en avez.',
        },
      ],
    },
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
    about: {
      title: 'Mercier Informatique',
      text: 'Depuis dix ans, Mercier Informatique accompagne les foyers et les petites entreprises de Lyon et de la Métropole.\n\nNotre principe : expliquer sans jargon, annoncer le prix avant d’intervenir, et laisser une installation que vous comprenez.',
    },
    benefits: {
      title: 'Notre façon de travailler',
      items: [
        { title: 'Des explications claires', text: 'Vous savez ce qui a été fait et pourquoi.' },
        {
          title: 'Un devis avant d’intervenir',
          text: 'Le prix est annoncé et validé au préalable.',
        },
        { title: 'Chez vous ou à distance', text: 'Selon la panne et ce qui vous arrange.' },
      ],
    },
    process: {
      title: 'Comment ça se passe',
      steps: [
        { title: 'Vous décrivez le problème', text: 'Par téléphone ou avec le formulaire.' },
        {
          title: 'Nous posons un diagnostic',
          text: 'À distance quand c’est possible, sinon sur place.',
        },
        { title: 'Nous réparons et expliquons', text: 'Avec un compte rendu de l’intervention.' },
      ],
    },
    faq: {
      title: 'Questions fréquentes',
      items: [
        {
          question: 'Intervenez-vous à domicile ?',
          answer: 'Oui, à Lyon et dans la Métropole, ou à distance quand la panne le permet.',
        },
        {
          question: 'Mes données sont-elles en sécurité ?',
          answer:
            'Oui. Nous n’ouvrons que ce qui est nécessaire au dépannage, en toute confidentialité.',
        },
        {
          question: 'Pouvez-vous me conseiller pour un achat ?',
          answer: 'Oui, selon votre usage et votre budget.',
        },
        {
          question: 'Travaillez-vous avec les entreprises ?',
          answer: 'Oui, indépendants et petites entreprises, ponctuellement ou dans la durée.',
        },
      ],
    },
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
    contact:
      'Parlez-nous de votre projet : nous passons prendre les mesures et vous remettons un devis.',
    about: {
      title: 'L’atelier',
      text: 'Atelier Lambert conçoit et fabrique des ouvrages en bois sur mesure, dans son atelier d’Angers.\n\nChaque projet commence chez vous, par une prise de mesures et un échange sur l’usage, les essences et les finitions.',
    },
    benefits: {
      title: 'Le sur-mesure, concrètement',
      items: [
        {
          title: 'Fabriqué à l’atelier',
          text: 'Chaque pièce est réalisée à Angers, pour votre intérieur.',
        },
        {
          title: 'Des essences choisies avec vous',
          text: 'Nous vous montrons les bois et les finitions avant de commencer.',
        },
        { title: 'Une pose soignée', text: 'Par ceux qui ont fabriqué l’ouvrage.' },
      ],
    },
    process: {
      title: 'Les étapes de votre projet',
      steps: [
        { title: 'La visite', text: 'Prise de mesures et échange sur vos envies.' },
        { title: 'Le dessin et le devis', text: 'Vous validez le plan, les matériaux et le prix.' },
        { title: 'La fabrication et la pose', text: 'À l’atelier, puis chez vous.' },
      ],
    },
    faq: {
      title: 'Questions fréquentes',
      items: [
        {
          question: 'Vous déplacez-vous pour prendre les mesures ?',
          answer: 'Oui, c’est la première étape de chaque projet.',
        },
        {
          question: 'Quels bois utilisez-vous ?',
          answer: 'Nous choisissons l’essence avec vous, selon l’usage et le rendu souhaité.',
        },
        {
          question: 'Comment entretenir un ouvrage en bois ?',
          answer: 'Nous vous remettons des conseils d’entretien adaptés à la finition.',
        },
        {
          question: 'Travaillez-vous avec des architectes ?',
          answer: 'Oui, sur plan ou en conception partagée.',
        },
      ],
    },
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
    about: {
      title: 'La maison',
      text: 'Le Petit Comptoir est un restaurant de quartier, à Lyon. On y sert une cuisine faite maison, dans une salle où l’on se parle d’une table à l’autre.\n\nLa carte est courte et suit les saisons.',
    },
    benefits: {
      title: 'L’esprit du comptoir',
      items: [
        { title: 'Une cuisine faite maison', text: 'Préparée sur place, chaque jour.' },
        { title: 'Une carte courte', text: 'Peu de plats, renouvelés au fil des saisons.' },
        {
          title: 'Une table conviviale',
          text: 'Pour un déjeuner entre collègues comme pour un dîner entre amis.',
        },
      ],
    },
    faq: {
      title: 'Questions fréquentes',
      items: [
        {
          question: 'Faut-il réserver ?',
          answer: 'C’est conseillé, surtout le soir et en fin de semaine.',
        },
        {
          question: 'Accueillez-vous les groupes ?',
          answer: 'Oui, sur réservation : indiquez-nous le nombre de convives.',
        },
        {
          question: 'Proposez-vous des plats végétariens ?',
          answer:
            'Signalez-le à la réservation, nous vous dirons ce que propose la carte du moment.',
        },
        {
          question: 'Peut-on privatiser le restaurant ?',
          answer: 'Contactez-nous avec votre date, nous étudions votre demande.',
        },
      ],
    },
    hours: [
      {
        days: ['TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'],
        opens: '12:00',
        closes: '22:30',
      },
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
    about: {
      title: 'La maison',
      text: 'Maison Auguste est un salon de barbier à Bordeaux. Coupe aux ciseaux, taille de barbe, rasage traditionnel : chaque rendez-vous suit le même rituel, sans précipitation.\n\nOn y vient pour le geste, et pour le moment.',
    },
    benefits: {
      title: 'Le rituel',
      items: [
        { title: 'Le temps du geste', text: 'Un rendez-vous à votre rythme, jamais à la chaîne.' },
        {
          title: 'Le rasage traditionnel',
          text: 'Mousse montée au blaireau, serviette chaude, baume.',
        },
        {
          title: 'Des conseils d’entretien',
          text: 'Pour garder votre barbe nette entre deux visites.',
        },
      ],
    },
    faq: {
      title: 'Questions fréquentes',
      items: [
        {
          question: 'Comment réserver ?',
          answer: 'Avec le formulaire de cette page ou par téléphone.',
        },
        {
          question: 'Combien de temps dure un rendez-vous ?',
          answer: 'Cela dépend de la prestation : nous vous l’indiquons à la réservation.',
        },
        {
          question: 'Comment entretenir ma barbe chez moi ?',
          answer: 'Nous vous montrons les gestes et les produits adaptés en fin de séance.',
        },
        { question: 'Proposez-vous des cartes cadeaux ?', answer: 'Oui, à demander au salon.' },
      ],
    },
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
    contact:
      'Parlez-moi de votre projet et de la date : je vous envoie une proposition personnalisée.',
    about: {
      title: 'Derrière l’objectif',
      text: 'Studio Lumen est un studio de photographie installé à Bordeaux. Mariages, portraits, images d’entreprise : je travaille en lumière naturelle, sans poses imposées.\n\nAvant chaque séance, nous prenons le temps de préparer ensemble les lieux, les moments et l’ambiance.',
    },
    benefits: {
      title: 'Ma façon de photographier',
      items: [
        {
          title: 'Des images naturelles',
          text: 'Je vous suis discrètement, sans vous faire poser.',
        },
        { title: 'Une préparation ensemble', text: 'Lieux, horaires, moments à ne pas manquer.' },
        {
          title: 'Une galerie soignée',
          text: 'Des photos retouchées, livrées dans une galerie en ligne.',
        },
      ],
    },
    process: {
      title: 'Le déroulé',
      steps: [
        { title: 'Nous faisons connaissance', text: 'Un échange sur votre projet et vos envies.' },
        { title: 'La séance', text: 'En extérieur, chez vous ou sur le lieu de l’événement.' },
        { title: 'La livraison', text: 'Vos images retouchées, dans une galerie privée.' },
      ],
    },
    faq: {
      title: 'Questions fréquentes',
      items: [
        {
          question: 'Comment préparer une séance ?',
          answer: 'Je vous envoie quelques conseils simples sur les tenues et les lieux.',
        },
        {
          question: 'Comment sont livrées les photos ?',
          answer: 'Dans une galerie en ligne privée, à télécharger.',
        },
        { question: 'Vous déplacez-vous hors de Bordeaux ?', answer: 'Oui, dans toute la région.' },
        {
          question: 'Comment réserver une date ?',
          answer: 'Écrivez-moi avec le formulaire, en précisant la date et le lieu.',
        },
      ],
    },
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
    about: {
      title: 'Move Studio',
      text: 'Move Studio propose du coaching sportif à Marseille, à domicile ou en plein air. Les séances s’adaptent à votre niveau et à votre emploi du temps.\n\nOn commence par un échange sur vos objectifs, puis on construit un programme qui vous ressemble.',
    },
    benefits: {
      title: 'Ce que vous y gagnez',
      items: [
        {
          title: 'Un programme à votre niveau',
          text: 'Construit après un premier échange, ajusté séance après séance.',
        },
        {
          title: 'Chez vous ou dehors',
          text: 'Pas de salle obligatoire : le lieu s’adapte à vous.',
        },
        { title: 'Un suivi régulier', text: 'Le même coach, qui connaît votre progression.' },
      ],
    },
    process: {
      title: 'Pour commencer',
      steps: [
        { title: 'Un premier échange', text: 'Vos objectifs, votre niveau, vos contraintes.' },
        { title: 'Une séance découverte', text: 'Pour tester le rythme et les exercices.' },
        { title: 'Votre programme', text: 'Des séances régulières, adaptées au fil du temps.' },
      ],
    },
    faq: {
      title: 'Questions fréquentes',
      items: [
        {
          question: 'Faut-il déjà être sportif ?',
          answer: 'Non, les séances partent de votre niveau.',
        },
        {
          question: 'Quel matériel prévoir ?',
          answer: 'Une tenue confortable et de l’eau : le reste est fourni.',
        },
        {
          question: 'Où ont lieu les séances ?',
          answer: 'À votre domicile ou en extérieur, à Marseille.',
        },
        { question: 'Peut-on s’entraîner à deux ?', answer: 'Oui, en duo ou en petit groupe.' },
      ],
    },
    hours: [
      {
        days: ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'],
        opens: '07:00',
        closes: '21:00',
      },
      { days: ['SATURDAY'], opens: '08:00', closes: '13:00' },
    ],
  },
};
