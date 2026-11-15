import type { TradeId } from '@vitrio/site-schema';

/**
 * Fiche de rédaction d'un métier (étape 26), en plus de ses consignes de ton et d'interdits
 * (`TRADE_BRIEFS`) : ce que ses clients veulent savoir avant d'appeler, le vocabulaire du
 * métier, et les thèmes de questions fréquentes. Ce sont des pistes de rédaction, jamais des
 * faits sur l'entreprise : rien ici ne doit être affirmé si les données saisies ne le disent pas.
 */
export interface TradeInsight {
  /** Ce que le client cherche à savoir ou craint avant de prendre contact. */
  clients: string;
  /** Mots du métier à employer naturellement (référencement local). */
  words: string;
  /** Thèmes de questions fréquentes, à traiter sans inventer de fait. */
  faq: string;
}

export const TRADE_INSIGHTS: Readonly<Record<TradeId, TradeInsight>> = {
  plombier: {
    clients:
      'Savoir si quelqu’un peut venir, combien cela va coûter et si le prix annoncé sera tenu.',
    words: 'fuite, canalisation, robinetterie, chauffe-eau, sanitaires, dégât des eaux, débouchage',
    faq: 'devis avant intervention, que faire en attendant en cas de fuite, types de travaux pris en charge, communes desservies',
  },
  electricien: {
    clients:
      'Être rassuré sur la sécurité de l’installation et comprendre les travaux avant de s’engager.',
    words: 'tableau électrique, mise aux normes, panne, prises, éclairage, rénovation électrique',
    faq: 'signes d’une installation vétuste, déroulé d’une mise aux normes, devis, coupure de courant pendant les travaux',
  },
  chauffagiste: {
    clients: 'Ne pas rester sans chauffage ni eau chaude, et savoir quand faire l’entretien.',
    words: 'chaudière, pompe à chaleur, entretien annuel, radiateurs, eau chaude, dépannage',
    faq: 'fréquence de l’entretien, que vérifier avant d’appeler pour une panne, remplacement d’un appareil, devis',
  },
  menuisier: {
    clients: 'Voir que le travail est soigné et que le projet sera adapté à son logement.',
    words: 'sur-mesure, bois, fenêtres, portes, placards, escaliers, pose, agencement',
    faq: 'prise de mesures, choix des essences et matériaux, délais à préciser au devis, entretien du bois',
  },
  peintre: {
    clients: 'Un chantier propre, des finitions nettes et un logement vite rendu.',
    words: 'peinture intérieure, façade, préparation des supports, enduit, papier peint, finitions',
    faq: 'protection des meubles et des sols, préparation des murs, choix des finitions, pièces occupées pendant les travaux',
  },
  paysagiste: {
    clients: 'Un jardin qui reste beau sans y passer ses week-ends, et un interlocuteur régulier.',
    words: 'création de jardin, entretien, taille, tonte, plantations, haies, terrasse, élagage',
    faq: 'meilleure période pour planter ou tailler, entretien ponctuel ou régulier, évacuation des déchets verts, devis',
  },
  coiffeur: {
    clients: 'Être écouté, ressortir avec la coupe attendue et pouvoir réserver facilement.',
    words: 'coupe, couleur, balayage, brushing, soin, coiffure de mariage, conseil',
    faq: 'prise de rendez-vous, premier rendez-vous couleur, entretien entre deux visites, coiffures d’événement',
  },
  estheticienne: {
    clients: 'Un moment de calme, une hygiène irréprochable et des soins adaptés à sa peau.',
    words: 'soin du visage, épilation, manucure, beauté des pieds, modelage, institut',
    faq: 'déroulé d’un premier soin, préparation avant une épilation, fréquence des soins, cartes cadeaux si proposées',
  },
  kinesitherapeute: {
    clients: 'Savoir comment prendre rendez-vous et comment se déroule une séance.',
    words: 'rééducation, séance, bilan, prescription médicale, cabinet, soins à domicile',
    faq: 'documents à apporter, déroulé d’une première séance, prise de rendez-vous, séances à domicile si proposées',
  },
  osteopathe: {
    clients: 'Comprendre le déroulé d’une consultation et savoir à qui elle s’adresse.',
    words: 'consultation, ostéopathie, cabinet, nourrissons, sportifs, femmes enceintes',
    faq: 'déroulé d’une consultation, tenue à prévoir, à qui s’adresse l’ostéopathie, prise de rendez-vous',
  },
  coach: {
    clients:
      'Un accompagnement adapté à son niveau, sans jugement, et des séances qui tiennent dans son agenda.',
    words:
      'coaching sportif, séance individuelle, remise en forme, programme personnalisé, à domicile, en extérieur',
    faq: 'déroulé d’une première séance, niveau requis, matériel à prévoir, lieu des séances',
  },
  photographe: {
    clients: 'Être à l’aise devant l’objectif et savoir ce qu’il recevra après la séance.',
    words: 'séance photo, portrait, mariage, reportage, famille, entreprise, retouche, galerie',
    faq: 'préparation d’une séance, livraison des photos, lieux de prise de vue, réservation d’une date',
  },
  fleuriste: {
    clients: 'Des fleurs fraîches, un conseil sincère et un bouquet qui correspond à l’occasion.',
    words: 'bouquet, composition florale, fleurs de saison, mariage, deuil, plantes, livraison',
    faq: 'commande d’un bouquet, fleurs de saison, compositions pour un événement, conservation des fleurs',
  },
  restaurant: {
    clients: 'Savoir ce qu’on y mange, dans quelle ambiance, et comment réserver.',
    words: 'cuisine maison, carte, menu, produits frais, réservation, terrasse, repas de groupe',
    faq: 'réservation, accueil des groupes, régimes alimentaires à signaler, privatisation si proposée',
  },
  macon: {
    clients: 'Un chantier bien mené, un artisan qui tient ses engagements et un devis lisible.',
    words: 'gros œuvre, maçonnerie, extension, dalle, mur, rénovation, ouverture de mur',
    faq: 'étapes d’un chantier, devis, démarches à prévoir par le client, saison des travaux',
  },
  couvreur: {
    clients: 'Arrêter une fuite vite et savoir dans quel état est vraiment sa toiture.',
    words: 'toiture, couverture, tuiles, ardoises, zinguerie, gouttières, fuite, démoussage',
    faq: 'signes d’une toiture à réparer, que faire en cas de fuite, entretien de la toiture, devis',
  },
  carreleur: {
    clients:
      'Des joints réguliers, des coupes propres et un conseil pour choisir le bon carrelage.',
    words: 'carrelage, faïence, pose, salle de bain, cuisine, terrasse, joints, mosaïque',
    faq: 'préparation du support, choix du carrelage selon la pièce, durée de séchage, pose sur ancien carrelage',
  },
  serrurier: {
    clients: 'Rentrer chez soi sans mauvaise surprise sur la facture.',
    words: 'ouverture de porte, serrure, clé, blindage, cylindre, dépannage, sécurisation',
    faq: 'prix annoncé avant intervention, porte claquée ou clé perdue, changement de serrure, justificatif demandé',
  },
  plaquiste: {
    clients: 'Des murs et plafonds droits, prêts à peindre, et un chantier propre.',
    words:
      'plaques de plâtre, cloison, plafond, isolation, doublage, bandes, aménagement de combles',
    faq: 'création d’une cloison, isolation phonique ou thermique, finitions avant peinture, devis',
  },
  charpentier: {
    clients: 'Un ouvrage solide, réalisé par quelqu’un qui connaît le bois.',
    words: 'charpente, ossature bois, traitement, rénovation, extension, terrasse bois, carport',
    faq: 'diagnostic d’une charpente ancienne, choix du bois, étapes d’un chantier, devis',
  },
  cuisiniste: {
    clients:
      'Une cuisine pensée pour sa façon de vivre, et un seul interlocuteur du plan à la pose.',
    words: 'cuisine sur-mesure, conception, plan de travail, rangements, électroménager, pose',
    faq: 'étapes d’un projet de cuisine, prise de mesures, choix des matériaux, déroulé de la pose',
  },
  multiservice: {
    clients: 'Quelqu’un de ponctuel pour les petits travaux que personne ne veut prendre.',
    words: 'petits travaux, bricolage, montage de meubles, réparations, entretien, fixation',
    faq: 'types de petits travaux acceptés, fourniture du matériel, devis, intervention courte',
  },
  barbier: {
    clients: 'Une coupe et une barbe nettes, dans un lieu où l’on prend son temps.',
    words: 'taille de barbe, rasage, coupe homme, dégradé, soin, salon',
    faq: 'prise de rendez-vous, entretien de la barbe à la maison, durée d’une prestation, première visite',
  },
  onglerie: {
    clients: 'Une pose qui tient, un matériel propre et un résultat soigné.',
    words: 'pose d’ongles, vernis semi-permanent, gel, manucure, nail art, dépose',
    faq: 'préparation avant une pose, entretien entre deux rendez-vous, dépose, prise de rendez-vous',
  },
  masseur: {
    clients: 'Un vrai moment de détente, dans un cadre calme et respectueux.',
    words: 'massage bien-être, relaxation, détente, huiles, modelage, séance',
    faq: 'déroulé d’une séance, tenue, choix du massage, bons cadeaux si proposés',
  },
  tatoueur: {
    clients: 'Un projet compris, une hygiène stricte et un artiste dont le style lui plaît.',
    words: 'tatouage, projet personnalisé, dessin, flash, studio, retouche, cicatrisation',
    faq: 'préparation d’un projet, déroulé d’une séance, soins après le tatouage, prise de rendez-vous',
  },
  infirmier: {
    clients: 'Savoir quels soins sont assurés, où, et comment joindre le cabinet.',
    words: 'soins infirmiers, soins à domicile, cabinet, prise de sang, pansements, prescription',
    faq: 'soins à domicile, documents à préparer, prise de rendez-vous, secteur de tournée',
  },
  psychologue: {
    clients:
      'Oser un premier contact, en sachant à quoi s’attendre et que tout reste confidentiel.',
    words: 'consultation, accompagnement, écoute, séance, cabinet, adultes, adolescents',
    faq: 'déroulé d’un premier rendez-vous, confidentialité, durée d’une séance, à qui s’adresse le cabinet',
  },
  dieteticien: {
    clients: 'Un accompagnement réaliste, sans régime culpabilisant.',
    words:
      'consultation diététique, bilan alimentaire, rééquilibrage, suivi, habitudes alimentaires',
    faq: 'déroulé d’un premier bilan, fréquence du suivi, à qui s’adresse la consultation, téléconsultation si proposée',
  },
  sophrologue: {
    clients: 'Comprendre ce qu’est une séance et ce qu’elle peut lui apporter au quotidien.',
    words: 'sophrologie, séance, respiration, relaxation, gestion du stress, sommeil',
    faq: 'déroulé d’une séance, séance individuelle ou en groupe, à qui s’adresse la sophrologie, tenue',
  },
  podologue: {
    clients: 'Savoir quels soins sont proposés et comment se passe le rendez-vous.',
    words: 'pédicurie, podologie, soins des pieds, semelles orthopédiques, bilan, cabinet',
    faq: 'déroulé d’un bilan, documents à apporter, soins à domicile si proposés, prise de rendez-vous',
  },
  yoga: {
    clients: 'Un cours adapté à son niveau, où l’on ose venir même débutant.',
    words: 'cours de yoga, postures, respiration, débutants, cours collectif, cours particulier',
    faq: 'niveau requis, matériel à apporter, cours d’essai si proposé, déroulé d’un cours',
  },
  boulangerie: {
    clients: 'Du bon pain fait sur place et savoir ce que l’on peut commander.',
    words: 'pain, viennoiseries, pâtisseries, fait maison, fournil, commande, snacking',
    faq: 'commandes pour un événement, pains spéciaux, réservation la veille, allergènes à demander en boutique',
  },
  boucherie: {
    clients: 'Une viande de qualité et un conseil pour bien la choisir et la cuisiner.',
    words:
      'boucherie, charcuterie, viande, découpe, préparations maison, conseil de cuisson, commande',
    faq: 'commandes pour un repas, conseils de cuisson, préparations sur demande, colis si proposés',
  },
  caviste: {
    clients: 'Être conseillé sans se sentir jugé, pour un repas, un cadeau ou une découverte.',
    words: 'cave, vins, sélection, accords mets et vins, coffrets, conseil',
    faq: 'choix d’une bouteille pour un repas, idées de cadeau, commandes pour un événement, conservation',
  },
  traiteur: {
    clients: 'Un repas réussi sans avoir à s’en occuper le jour J.',
    words: 'traiteur, réception, buffet, cocktail, mariage, repas d’entreprise, sur-mesure',
    faq: 'préparation d’un devis, nombre de convives, régimes alimentaires, service et matériel si proposés',
  },
  foodtruck: {
    clients: 'Savoir ce qu’on y mange et comment le faire venir à son événement.',
    words: 'food truck, cuisine de rue, fait maison, événement, privatisation, à emporter',
    faq: 'privatisation pour un événement, commande à l’avance, régimes alimentaires, espace nécessaire',
  },
  cafe: {
    clients: 'Un lieu où l’on se sent bien, pour une pause ou pour travailler.',
    words: 'café, salon de thé, boissons chaudes, pâtisseries, brunch, à emporter',
    faq: 'réservation de table, privatisation si proposée, vente à emporter, accueil des groupes',
  },
  garagiste: {
    clients: 'Comprendre ce qui est fait sur sa voiture et ne payer que le nécessaire.',
    words:
      'entretien, révision, vidange, freinage, pneus, diagnostic, contrôle technique, réparation',
    faq: 'devis avant travaux, préparation au contrôle technique, prise de rendez-vous, marques prises en charge si précisées',
  },
  autoecole: {
    clients: 'Être mis en confiance, avancer à son rythme et comprendre les étapes.',
    words:
      'permis de conduire, code, leçons de conduite, conduite accompagnée, examen, inscription',
    faq: 'étapes de la formation, pièces à fournir à l’inscription, conduite accompagnée, planning des leçons',
  },
  nettoyage: {
    clients: 'Faire entrer chez soi quelqu’un de fiable, et retrouver un lieu vraiment propre.',
    words: 'ménage, entretien, nettoyage de locaux, vitres, repassage, prestation régulière',
    faq: 'prestation ponctuelle ou régulière, fourniture des produits, organisation des passages, devis',
  },
  demenageur: {
    clients: 'Que rien ne soit cassé et que tout soit réglé le jour prévu.',
    words: 'déménagement, emballage, cartons, transport, manutention, garde-meubles, monte-meubles',
    faq: 'préparation du déménagement, visite avant devis, objets fragiles, formules proposées si précisées',
  },
  informaticien: {
    clients: 'Un problème résolu sans jargon, et des explications pour ne plus y revenir.',
    words:
      'dépannage informatique, ordinateur, installation, réseau, sauvegarde, assistance, à domicile',
    faq: 'intervention à domicile ou à distance, sauvegarde des données, conseil d’achat, devis',
  },
  toiletteur: {
    clients: 'Confier son animal à quelqu’un de doux, qui prend le temps.',
    words: 'toilettage, bain, tonte, coupe ciseaux, démêlage, chiens, chats',
    faq: 'préparation de l’animal, fréquence du toilettage, animaux anxieux, prise de rendez-vous',
  },
  comptable: {
    clients: 'Un interlocuteur disponible qui explique, pas seulement qui produit des chiffres.',
    words:
      'comptabilité, bilan, déclarations, création d’entreprise, paie, conseil, accompagnement',
    faq: 'déroulé d’un premier rendez-vous, documents à transmettre, changement de cabinet, types d’entreprises accompagnées',
  },
  autre: {
    clients: 'Comprendre vite ce que fait le professionnel et comment le contacter.',
    words: 'ceux de la description fournie par le professionnel, sans en ajouter',
    faq: 'prise de contact, déroulé d’une prestation, zone couverte, devis',
  },
};
