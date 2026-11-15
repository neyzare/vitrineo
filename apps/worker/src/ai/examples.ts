import type { AiCopyInput } from '@vitrio/site-schema';

/**
 * Exemples de bonnes copies (étape 26), montrés au modèle : un métier du bâtiment avec
 * urgences, une profession de santé réglementée (ton sobre, aucune promesse) et un commerce de
 * bouche. Entreprises fictives. Chaque exemple passe les contrôles de `checkCopy` (vérifié par
 * un test) : un exemple fautif apprendrait la faute au modèle.
 */
export interface CopyExample {
  input: AiCopyInput;
  /** Réponse attendue, au format de `aiCopyOutputSchema`. */
  output: Record<string, unknown>;
}

export const COPY_EXAMPLES: readonly CopyExample[] = [
  {
    input: {
      trade: { trade: 'plombier' },
      activity: {
        businessName: 'Plomberie Lemaire',
        zone: 'Tours et 15 km autour',
        services: ['Dépannage et fuites', 'Chauffe-eau', 'Salle de bain'],
        highlight:
          'Devis gratuit avant chaque intervention. Je travaille seul : vous avez toujours le même interlocuteur.',
        emergency: true,
        foundedYear: 2011,
        credentials: ['Qualibat'],
        audience: 'INDIVIDUALS',
        tone: 'WARM',
      },
    },
    output: {
      seo: {
        title: 'Plombier à Tours : dépannage, chauffe-eau, salle de bain',
        description:
          'Plomberie Lemaire, plombier à Tours et 15 km autour : fuites, chauffe-eau, salle de bain. Devis gratuit avant chaque intervention, urgences 7j/7.',
      },
      hero: {
        badge: 'Tours et 15 km autour',
        title: 'Votre plombier à Tours, du dépannage à la salle de bain',
        subtitle:
          'Fuite, chauffe-eau en panne ou salle de bain à refaire : vous parlez à l’artisan qui viendra chez vous, et le devis est gratuit avant chaque intervention.',
        highlights: [
          'Devis gratuit avant intervention',
          'Artisan Qualibat depuis 2011',
          'Un seul interlocuteur',
        ],
      },
      titles: {
        services: 'Ce que je fais pour vous',
        gallery: 'Chantiers récents',
        reviews: 'Ce qu’en disent mes clients',
      },
      services: [
        {
          title: 'Dépannage et fuites',
          description:
            'Recherche de fuite, réparation de canalisation ou de robinetterie : je trouve l’origine du problème et je vous explique la réparation avant de commencer.',
        },
        {
          title: 'Chauffe-eau',
          description:
            'Remplacement ou entretien de votre chauffe-eau, avec un conseil sur le modèle adapté à votre foyer et à votre installation.',
        },
        {
          title: 'Salle de bain',
          description:
            'De la douche à la rénovation complète : je m’occupe de la plomberie et des sanitaires de votre salle de bain.',
        },
      ],
      emergency: {
        title: 'Une fuite ? Urgences 7j/7',
        text: 'Coupez l’arrivée d’eau au compteur et appelez : j’interviens 7 jours sur 7 à Tours et dans un rayon de 15 km.',
      },
      area: {
        title: 'Zone d’intervention',
        text: 'Je me déplace à Tours et dans les communes situées à 15 km autour, pour les dépannages comme pour les chantiers.',
      },
      contact: {
        title: 'Demander un devis gratuit',
        text: 'Décrivez votre besoin en quelques lignes, avec des photos si possible. Vous recevez un devis gratuit avant toute intervention.',
      },
      about: {
        title: 'Un artisan, pas une plateforme',
        text: 'Plomberie Lemaire, c’est un artisan installé à Tours depuis 2011. Je travaille seul : la personne que vous avez au téléphone est celle qui vient chez vous, du premier appel à la fin du chantier.\n\nL’entreprise est qualifiée Qualibat. Avant de commencer, je vous explique ce qui sera fait et ce que cela coûte.',
      },
      benefits: {
        title: 'Pourquoi m’appeler',
        items: [
          {
            title: 'Le prix connu à l’avance',
            text: 'Le devis est gratuit et vous le validez avant que je commence.',
          },
          {
            title: 'Toujours le même artisan',
            text: 'Pas de sous-traitant, pas d’inconnu chez vous.',
          },
          {
            title: 'Une qualification Qualibat',
            text: 'Un repère pour choisir un professionnel du bâtiment en confiance.',
          },
        ],
      },
      process: {
        title: 'Comment se passe une intervention',
        steps: [
          {
            title: 'Vous décrivez le problème',
            text: 'Par téléphone ou avec le formulaire. Une photo aide souvent à comprendre la situation.',
          },
          {
            title: 'Vous recevez le devis',
            text: 'Je vous indique ce qui est à faire et le prix, sans engagement de votre part.',
          },
          {
            title: 'J’interviens chez vous',
            text: 'Je répare, je vérifie que tout fonctionne et je vous montre ce qui a été fait.',
          },
        ],
      },
      faq: {
        title: 'Questions fréquentes',
        items: [
          {
            question: 'Le devis est-il vraiment gratuit ?',
            answer: 'Oui, et il vous est remis avant chaque intervention : vous décidez ensuite.',
          },
          {
            question: 'Que faire en attendant en cas de fuite ?',
            answer:
              'Fermez l’arrivée d’eau générale, coupez l’électricité si l’eau approche d’une prise, puis appelez. Je vous guide au téléphone.',
          },
          {
            question: 'Intervenez-vous le week-end ?',
            answer:
              'Oui, les urgences sont assurées 7 jours sur 7, dans toute la zone d’intervention.',
          },
          {
            question: 'Qui vient chez moi ?',
            answer: 'Moi. Vous avez donc le même interlocuteur de l’appel à la facture.',
          },
        ],
      },
      composition: {
        style: 'SOCLE',
        hero: 'split',
        sections: [
          { type: 'services', variant: 'cards' },
          { type: 'benefits', variant: 'list' },
          { type: 'emergency', variant: 'banner' },
          { type: 'about', variant: 'text' },
          { type: 'process', variant: 'steps' },
          { type: 'gallery', variant: 'grid' },
          { type: 'reviews', variant: 'cards' },
          { type: 'area', variant: 'chips' },
          { type: 'faq', variant: 'accordion' },
          { type: 'contact', variant: 'split' },
        ],
        pages: [],
      },
    },
  },
  {
    input: {
      trade: { trade: 'kinesitherapeute' },
      activity: {
        businessName: 'Cabinet de kinésithérapie Duval',
        zone: 'Angers, quartier de la Doutre',
        services: ['Rééducation après opération', 'Kinésithérapie du sport', 'Soins à domicile'],
        emergency: false,
        audience: 'INDIVIDUALS',
        tone: 'SOBER',
      },
    },
    output: {
      seo: {
        title: 'Kinésithérapeute à Angers | Cabinet Duval',
        description:
          'Cabinet de kinésithérapie Duval à Angers, quartier de la Doutre : rééducation après opération, kinésithérapie du sport et soins à domicile. Sur rendez-vous.',
      },
      hero: {
        badge: 'Angers, quartier de la Doutre',
        title: 'Kinésithérapeute à Angers, au cabinet ou à domicile',
        subtitle:
          'Rééducation après opération, kinésithérapie du sport et soins à domicile : le cabinet vous reçoit sur rendez-vous dans le quartier de la Doutre.',
        highlights: ['Sur rendez-vous', 'Soins à domicile', 'Quartier de la Doutre'],
      },
      titles: {
        services: 'Les soins proposés',
        gallery: 'Le cabinet en images',
        reviews: 'Avis des patients',
      },
      services: [
        {
          title: 'Rééducation après opération',
          description:
            'Après une intervention chirurgicale, les séances suivent la prescription de votre médecin et s’adaptent à l’évolution de votre rééducation.',
        },
        {
          title: 'Kinésithérapie du sport',
          description:
            'Prise en charge des blessures liées à la pratique sportive et accompagnement de la reprise, en lien avec vos objectifs.',
        },
        {
          title: 'Soins à domicile',
          description:
            'Lorsque vous ne pouvez pas vous déplacer, les séances prescrites peuvent avoir lieu chez vous.',
        },
      ],
      contact: {
        title: 'Prendre rendez-vous',
        text: 'Indiquez le motif de votre demande et vos disponibilités. Le cabinet vous recontacte pour fixer un rendez-vous.',
      },
      about: {
        title: 'Le cabinet',
        text: 'Le cabinet de kinésithérapie Duval est situé à Angers, dans le quartier de la Doutre. Il accueille les patients sur rendez-vous.\n\nLes soins sont assurés au cabinet ou à domicile, selon votre situation.',
      },
      benefits: {
        title: 'Votre prise en charge',
        items: [
          {
            title: 'Des séances sur rendez-vous',
            text: 'Un horaire convenu à l’avance, pour organiser vos soins autour de votre emploi du temps.',
          },
          {
            title: 'Au cabinet ou chez vous',
            text: 'Le déplacement à domicile est possible quand venir au cabinet est difficile.',
          },
          {
            title: 'Un suivi dans la durée',
            text: 'Chaque séance tient compte de la précédente et de ce que vous ressentez.',
          },
        ],
      },
      process: {
        title: 'Votre première séance',
        steps: [
          {
            title: 'Vous prenez rendez-vous',
            text: 'Par téléphone ou avec le formulaire, en précisant le motif de votre demande.',
          },
          {
            title: 'Vous apportez vos documents',
            text: 'Votre prescription médicale et, si vous en avez, vos comptes rendus et examens récents.',
          },
          {
            title: 'Un bilan ouvre le suivi',
            text: 'La première séance commence par un échange et un bilan, qui orientent les séances suivantes.',
          },
        ],
      },
      faq: {
        title: 'Questions fréquentes',
        items: [
          {
            question: 'Faut-il une prescription médicale ?',
            answer:
              'Apportez votre prescription lors de la première séance. En cas de doute sur votre situation, contactez le cabinet avant de venir.',
          },
          {
            question: 'Que faut-il apporter ?',
            answer:
              'Votre prescription, votre carte Vitale et les comptes rendus ou examens en lien avec votre demande.',
          },
          {
            question: 'Proposez-vous des soins à domicile ?',
            answer:
              'Oui, lorsque votre état ne vous permet pas de vous déplacer. Précisez-le lors de la prise de rendez-vous.',
          },
          {
            question: 'Comment prendre rendez-vous ?',
            answer:
              'Appelez le cabinet ou utilisez le formulaire de cette page : vous êtes recontacté pour convenir d’un horaire.',
          },
        ],
      },
      composition: {
        style: 'CLAIR',
        hero: 'centered',
        sections: [
          { type: 'services', variant: 'list' },
          { type: 'about', variant: 'text' },
          { type: 'process', variant: 'steps' },
          { type: 'benefits', variant: 'list' },
          { type: 'reviews', variant: 'cards' },
          { type: 'faq', variant: 'accordion' },
          { type: 'contact', variant: 'split' },
        ],
        pages: [],
      },
    },
  },
  {
    input: {
      trade: { trade: 'boulangerie' },
      activity: {
        businessName: 'Le Fournil des Halles',
        zone: 'Dijon, quartier des Halles',
        services: ['Pains au levain', 'Viennoiseries', 'Pâtisseries', 'Commandes pour événements'],
        highlight:
          'Tout est pétri et cuit sur place, chaque jour. Farines de meuniers de la région.',
        emergency: false,
        tone: 'WARM',
      },
    },
    output: {
      seo: {
        title: 'Boulangerie à Dijon, quartier des Halles | Le Fournil des Halles',
        description:
          'Pains au levain, viennoiseries et pâtisseries pétris et cuits sur place chaque jour à Dijon, quartier des Halles. Commandes pour vos événements.',
      },
      hero: {
        badge: 'Dijon, quartier des Halles',
        title: 'Du pain pétri et cuit sur place, chaque jour à Dijon',
        subtitle:
          'Pains au levain, viennoiseries et pâtisseries sortent du fournil du quartier des Halles, avec des farines de meuniers de la région.',
        highlights: [
          'Pétri et cuit sur place',
          'Farines de la région',
          'Commandes pour événements',
        ],
      },
      titles: {
        services: 'À la boulangerie',
        gallery: 'Dans le fournil',
        reviews: 'Les clients en parlent',
      },
      services: [
        {
          title: 'Pains au levain',
          description:
            'Des pains au levain façonnés à la main dans notre fournil, avec des farines de meuniers de la région.',
        },
        {
          title: 'Viennoiseries',
          description: 'Les viennoiseries sont préparées et cuites ici, comme le pain.',
        },
        {
          title: 'Pâtisseries',
          description:
            'Nos pâtisseries sortent du même fournil. Demandez conseil en boutique pour choisir.',
        },
        {
          title: 'Commandes pour événements',
          description:
            'Anniversaire, repas de famille ou réception : passez commande à l’avance, nous préparons pains, viennoiseries et pâtisseries pour vos invités.',
        },
      ],
      contact: {
        title: 'Passer une commande',
        text: 'Dites-nous pour quelle date et pour combien de personnes : nous vous répondons pour préparer votre commande.',
      },
      about: {
        title: 'Notre fournil',
        text: 'Au Fournil des Halles, tout est pétri et cuit sur place, chaque jour, dans le quartier des Halles à Dijon.\n\nNous travaillons avec des farines de meuniers de la région, et nous prenons le temps de vous conseiller, pour le pain du quotidien comme pour une commande.',
      },
      benefits: {
        title: 'Ce qui fait la différence',
        items: [
          {
            title: 'Fait sur place',
            text: 'Rien n’arrive tout prêt : la pâte est travaillée et cuite dans la boutique.',
          },
          {
            title: 'Des farines de la région',
            text: 'Nous nous fournissons auprès de meuniers des environs.',
          },
          {
            title: 'Vos commandes préparées',
            text: 'Pour un événement, tout est prêt à la date convenue.',
          },
        ],
      },
      faq: {
        title: 'Questions fréquentes',
        items: [
          {
            question: 'Peut-on commander pour un événement ?',
            answer:
              'Oui. Indiquez-nous la date et le nombre de personnes avec le formulaire ou en boutique.',
          },
          {
            question: 'Combien de temps à l’avance faut-il commander ?',
            answer:
              'Le plus tôt est le plus sûr, surtout pour une grande quantité. Contactez-nous pour vérifier ce qui est possible à votre date.',
          },
          {
            question: 'D’où viennent vos farines ?',
            answer:
              'De meuniers de la région. Demandez-nous en boutique, nous vous en parlons volontiers.',
          },
          {
            question: 'Où trouver la liste des allergènes ?',
            answer:
              'Elle est disponible en boutique. Signalez-nous toute allergie au moment de commander.',
          },
        ],
      },
      composition: {
        style: 'ECLAT',
        hero: 'photo',
        sections: [
          { type: 'services', variant: 'alternating' },
          { type: 'about', variant: 'split' },
          { type: 'benefits', variant: 'cards' },
          { type: 'gallery', variant: 'featured' },
          { type: 'reviews', variant: 'highlight' },
          { type: 'faq', variant: 'accordion' },
          { type: 'contact', variant: 'centered' },
        ],
        pages: [],
      },
    },
  },
];
