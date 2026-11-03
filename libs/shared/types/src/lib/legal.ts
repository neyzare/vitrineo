/**
 * Documents juridiques de Weboria (politique de confidentialité, mentions légales, conditions
 * générales de vente), affichés par la landing et par le tableau de bord.
 *
 * **Modèles à faire relire par un juriste** : les mentions entre crochets sont à compléter.
 * Passer `LEGAL_DOCUMENTS_REVIEWED` à `true` une fois validés retire l'avertissement des pages.
 * Registre des traitements correspondant : docs/legal/registre-des-traitements.md.
 */
import { PLAN_MONTHLY_PRICE_CENTS } from './plans';

export const LEGAL_DOCUMENTS_REVIEWED = false;

export interface LegalSection {
  title: string;
  paragraphs: readonly string[];
  items?: readonly string[];
}

export interface LegalDocument {
  title: string;
  /** Date de dernière mise à jour (`AAAA-MM-JJ`). */
  updatedOn: string;
  sections: readonly LegalSection[];
}

export const PRIVACY_POLICY: LegalDocument = {
  title: 'Politique de confidentialité',
  updatedOn: '2026-11-03',
  sections: [
    {
      title: 'Qui sommes-nous ?',
      paragraphs: [
        'Weboria crée, héberge et suit les sites des professionnels indépendants. Le responsable de traitement est [raison sociale], [adresse], [SIREN]. Pour toute question sur vos données : contact@weboria.fr.',
      ],
    },
    {
      title: 'Deux rôles selon les données',
      paragraphs: [
        'Pour les données de nos clients (votre compte, votre abonnement, votre site), Weboria est responsable de traitement.',
        'Pour les demandes que les visiteurs envoient sur le site d’un client, le client est responsable de traitement et Weboria agit pour son compte, comme sous-traitant. Pour exercer vos droits sur une demande envoyée à un professionnel, adressez-vous d’abord à lui ; nous l’aidons à y répondre.',
      ],
    },
    {
      title: 'Les données que nous traitons',
      paragraphs: ['Selon votre utilisation de Weboria :'],
      items: [
        'Compte : nom, prénom, adresse e-mail, téléphone, mot de passe (jamais stocké en clair).',
        'Abonnement : formule, factures, résumé de la carte bancaire (le paiement est traité par Stripe).',
        'Site : textes, coordonnées professionnelles, photos (les métadonnées de position sont retirées).',
        'Demandes reçues par les sites : nom, coordonnées et message du visiteur, historique des échanges.',
        'Statistiques de visite : anonymes, sans cookie, sans adresse IP conservée ; un identifiant aléatoire de visiteur seulement avec son accord (voir « Cookies et traceurs »).',
        'Demandes reçues par les sites : la page depuis laquelle la demande est envoyée et sa provenance (moteur de recherche, Google Maps, lien direct), pour que le professionnel sache comment le client l’a trouvé.',
      ],
    },
    {
      title: 'Cookies et traceurs',
      paragraphs: [
        'Weboria n’utilise aucun cookie publicitaire ou de réseau social. La mesure d’audience est anonyme et exemptée de consentement (article 82 de la loi Informatique et Libertés, lignes directrices de la CNIL). Une mesure avancée n’est activée que si vous cliquez sur « Accepter » dans le bandeau ; « Refuser » est aussi simple, et votre choix (gardé 6 mois) se change à tout moment avec le lien « Gérer les cookies » en bas de page.',
      ],
      items: [
        'weboria.fr (présentation, modèles) : aucun cookie. Mesure anonyme : la provenance de la visite et la campagne (paramètres « utm » du lien), gardées le temps de l’onglet. Avec votre accord : un identifiant aléatoire propre à weboria.fr (13 mois au plus, sans prolongation), le nombre de vos visites et les pages consultées, pour savoir ce qui intéresse les visiteurs qui reviennent.',
        'Espace client : un cookie de session qui vous garde connecté (supprimé à la déconnexion, 30 jours au plus), un cookie temporaire qui sécurise la connexion avec Google (10 minutes), et, dans le stockage de votre navigateur, le site que vous avez choisi d’afficher et le modèle choisi avant l’inscription (7 jours).',
        'Sites des professionnels : aucun cookie. La mesure d’audience est anonyme et réservée au site ; elle garde, le temps de l’onglet, la provenance et la campagne de la visite. Avec l’accord du visiteur (bandeau du site) : un identifiant aléatoire propre au site (13 mois au plus), ses visites et pages consultées, rattachés à sa demande de contact. Aucune mesure si le navigateur demande à ne pas être suivi (Global Privacy Control, Do Not Track). Les formulaires sont protégés des robots par Cloudflare Turnstile (sécurité).',
      ],
    },
    {
      title: 'Pourquoi et sur quelle base',
      paragraphs: [
        'Nous traitons ces données pour fournir le service souscrit (exécution du contrat), tenir notre comptabilité (obligation légale) et mesurer l’audience des sites de façon anonyme (intérêt légitime) et, avec l’accord du visiteur, de façon avancée (consentement). Les notifications et récapitulatifs se règlent dans les paramètres.',
        'L’intelligence artificielle rédige les textes, rapports et conseils à partir de statistiques agrégées : les coordonnées des visiteurs et le nom des auteurs d’avis ne lui sont jamais transmis.',
      ],
    },
    {
      title: 'Combien de temps',
      paragraphs: [],
      items: [
        'Compte et site : tant que le compte existe, y compris après la fin de l’abonnement [durée maximale à définir] ; à la suppression du compte, le site est mis hors ligne aussitôt et les données sont effacées dans la foulée.',
        'Demandes reçues : supprimées automatiquement après la durée choisie par le professionnel (6 mois à 3 ans sans activité, 3 ans par défaut).',
        'Statistiques brutes : 13 mois au plus (jamais plus de 25 mois), ensuite seuls des totaux quotidiens anonymes restent.',
        'Factures : conservées 10 ans, durée imposée par la loi comptable (article L123-22 du Code de commerce).',
      ],
    },
    {
      title: 'Qui y a accès',
      paragraphs: [
        'L’équipe Weboria habilitée et nos prestataires, chacun pour sa mission : hébergement et stockage des images (Hetzner, Allemagne), envoi d’e-mails (Resend, États-Unis), SMS (Brevo), paiement (Stripe), noms de domaine (OVHcloud), rédaction par l’IA (Anthropic), diffusion des pages de weboria.fr et de ses sous-domaines (Cloudflare), suivi des erreurs techniques, sans donnée personnelle (Sentry). Les transferts hors de l’Union européenne sont encadrés par les clauses contractuelles types de la Commission européenne et, lorsque le prestataire y est certifié, par le cadre de protection des données UE-États-Unis (Data Privacy Framework). Nous ne vendons aucune donnée.',
      ],
    },
    {
      title: 'Vos droits',
      paragraphs: [
        'Vous pouvez accéder à vos données, les rectifier, les effacer, en limiter le traitement, vous y opposer et les récupérer. Depuis votre espace, l’export complet et la suppression du compte se font en quelques clics (Paramètres, Données et RGPD). Vous pouvez aussi nous écrire à contact@weboria.fr.',
        'Si vous estimez que vos droits ne sont pas respectés, vous pouvez saisir la CNIL (cnil.fr).',
      ],
    },
  ],
};

export const LEGAL_NOTICE: LegalDocument = {
  title: 'Mentions légales',
  updatedOn: '2026-11-03',
  sections: [
    {
      title: 'Éditeur',
      paragraphs: [
        'Le site weboria.fr et le service Weboria sont édités par [raison sociale], [forme juridique] au capital de [montant] €, immatriculée au RCS de [ville] sous le numéro [SIREN], dont le siège est situé [adresse]. Numéro de TVA intracommunautaire : [numéro].',
        'Directeur de la publication : [nom et prénom]. Contact : contact@weboria.fr, [téléphone].',
      ],
    },
    {
      title: 'Hébergement',
      paragraphs: [
        'Le site et les sites des clients sont hébergés par Hetzner Online GmbH, Industriestr. 25, 91710 Gunzenhausen, Allemagne, +49 9831 505-0.',
      ],
    },
    {
      title: 'Propriété intellectuelle',
      paragraphs: [
        'La marque Weboria, le logo, les textes et la présentation de ce site appartiennent à [raison sociale]. Toute reproduction sans autorisation est interdite. Les contenus des sites des clients appartiennent à chaque client.',
      ],
    },
    {
      title: 'Données personnelles et cookies',
      paragraphs: [
        'Ce site ne dépose aucun cookie. Sa mesure d’audience, anonyme, et le suivi des visites avec votre accord sont décrits, comme le traitement des données des clients, dans la politique de confidentialité.',
      ],
    },
  ],
};

const euros = (cents: number) => `${cents / 100} €`;

export const TERMS_OF_SALE: LegalDocument = {
  title: 'Conditions générales de vente',
  updatedOn: '2026-11-03',
  sections: [
    {
      title: 'Objet',
      paragraphs: [
        'Les présentes conditions régissent l’abonnement au service Weboria, proposé par [raison sociale] aux professionnels (artisans, commerçants, professions libérales et indépendants) : création, hébergement et maintenance d’un site vitrine, nom de domaine et outils de suivi des demandes de clients. Le service est réservé aux professionnels agissant pour leur activité.',
      ],
    },
    {
      title: 'Formules et prix',
      paragraphs: [
        'Trois formules sont proposées, facturées par mois ou par an (l’abonnement annuel équivaut à dix mois). Prix hors taxes, TVA en sus au taux en vigueur :',
      ],
      items: [
        `Essentiel : ${euros(PLAN_MONTHLY_PRICE_CENTS.essentiel)} HT par mois. Site adapté au métier, hébergement, nom de domaine, maintenance et statistiques de base.`,
        `Pro : ${euros(PLAN_MONTHLY_PRICE_CENTS.pro)} HT par mois. Tout Essentiel, avec le suivi des demandes de clients, les statistiques avancées et Search Console, le rapport mensuel et les conseils de l’IA, et les alertes SMS.`,
        `Premium : ${euros(PLAN_MONTHLY_PRICE_CENTS.premium)} HT par mois. Tout Pro, avec deux modifications du site par mois faites par Weboria, l’éditeur avancé (sections et pages), les pages par ville et la prise de rendez-vous en ligne.`,
        'Un changement de formule en cours de période est facturé au prorata.',
      ],
    },
    {
      title: 'Souscription et mise en ligne',
      paragraphs: [
        'Le client crée son compte, répond aux questions sur son activité, choisit le style de son site, son adresse et sa formule, puis règle le premier paiement par carte bancaire. Le site est mis en ligne dès la confirmation du paiement. Le client relit les textes rédigés par l’intelligence artificielle et reste responsable des informations publiées sur son site (coordonnées, mentions légales, tarifs).',
      ],
    },
    {
      title: 'Durée et résiliation',
      paragraphs: [
        'L’abonnement est sans engagement de durée : il se renouvelle à chaque période et peut être résilié à tout moment depuis l’espace client. La résiliation prend effet à la fin de la période payée ; aucun remboursement au prorata n’est dû. À l’échéance, le site est mis en pause et les données restent conservées tant que le compte existe [durée maximale de conservation après résiliation à définir].',
        'Le client peut à tout moment exporter ses données ou supprimer son compte. La suppression du compte met le site hors ligne et résilie l’abonnement immédiatement, sans remboursement de la période en cours ; le code de transfert du nom de domaine doit être récupéré avant, il n’est plus accessible ensuite.',
      ],
    },
    {
      title: 'Paiement et impayés',
      paragraphs: [
        'Les paiements sont traités par Stripe. En cas d’échec de paiement, de nouvelles tentatives sont faites et le client est prévenu par e-mail ; sans régularisation, le site est mis en pause jusqu’au paiement. Toute somme impayée à son échéance porte de plein droit des pénalités de retard au taux de trois fois le taux d’intérêt légal, ainsi qu’une indemnité forfaitaire de 40 € pour frais de recouvrement (article L441-10 du Code de commerce).',
      ],
    },
    {
      title: 'Nom de domaine',
      paragraphs: [
        'Le nom de domaine inclus est choisi parmi les adresses disponibles en .fr ou .com, dans la limite de 15 € HT par an ; il est enregistré au nom de l’entreprise du client, qui en est titulaire. Weboria le renouvelle tant que l’abonnement est actif. Le client peut le transférer à tout moment grâce au code de transfert disponible dans son espace. Après la fin de l’abonnement ou la suppression du compte, il n’est plus renouvelé par Weboria.',
      ],
    },
    {
      title: 'Données personnelles',
      paragraphs: [
        'Pour les demandes reçues par le site du client, le client est responsable de traitement et Weboria agit comme sous-traitant, dans les conditions de l’article 28 du RGPD précisées ci-dessous (accord de sous-traitance). La politique de confidentialité décrit les traitements dont Weboria est responsable.',
      ],
    },
    {
      title: 'Accord de sous-traitance (article 28 du RGPD)',
      paragraphs: [
        'Cet accord fait partie des présentes conditions et s’applique aux données personnelles que Weboria traite pour le compte du client pendant toute la durée de l’abonnement.',
      ],
      items: [
        'Objet et finalité : recevoir, conserver et transmettre au client les demandes envoyées par les visiteurs de son site (formulaire de contact, demande de devis, prise de rendez-vous), et mesurer les visites qui ont mené à ces demandes.',
        'Données et personnes concernées : visiteurs du site du client qui le contactent ; nom, coordonnées, message, rendez-vous demandé, page d’arrivée et provenance de la visite et, avec l’accord du visiteur, ses visites et pages consultées.',
        'Instructions : Weboria ne traite ces données que sur instruction documentée du client, que constituent les présentes conditions et les réglages de son espace, et l’informe si une instruction lui paraît contraire au RGPD.',
        'Confidentialité et sécurité : seules les personnes habilitées de Weboria, tenues à la confidentialité, y accèdent. Weboria applique des mesures adaptées : chiffrement des échanges, cloisonnement des données de chaque client, mots de passe hachés, journaux sans adresse IP ni donnée de contact, sauvegardes chiffrées.',
        'Sous-traitants ultérieurs : le client autorise le recours à Hetzner (hébergement, Allemagne), Resend (e-mails, États-Unis), Brevo (SMS, France), Cloudflare (diffusion et protection des formulaires, États-Unis) et Sentry (suivi des erreurs, sans donnée de contact). Weboria les lie par des obligations équivalentes et informe le client de tout changement envisagé, qu’il peut refuser en résiliant son abonnement.',
        'Transferts hors de l’Union européenne : encadrés par les clauses contractuelles types de la Commission européenne et, lorsque le prestataire y est certifié, par le Data Privacy Framework.',
        'Droits des personnes : Weboria aide le client à y répondre ; l’export et la suppression d’une demande se font depuis son espace.',
        'Violation de données : Weboria notifie le client dans les meilleurs délais, et au plus tard 48 heures après en avoir pris connaissance, avec les informations dont il dispose, pour lui permettre de prévenir la CNIL dans les 72 heures.',
        'Conservation et fin du contrat : les demandes sont supprimées après la durée choisie par le client dans son espace ; à la suppression du compte, toutes les données sont effacées, le client pouvant les exporter avant. Les sauvegardes chiffrées sont écrasées selon leur cycle de rétention.',
        'Contrôle : Weboria met à disposition du client les informations nécessaires pour démontrer le respect de ces obligations et permet un audit, une fois par an, aux frais du client et après un préavis de 30 jours.',
      ],
    },
    {
      title: 'Disponibilité et responsabilité',
      paragraphs: [
        'Weboria met en œuvre les moyens raisonnables pour assurer la disponibilité et la sécurité du service (obligation de moyens). Les interruptions pour maintenance sont, autant que possible, programmées aux heures creuses. Weboria n’est pas responsable des dommages indirects (perte de chiffre d’affaires, de clientèle ou de données dont le client n’a pas fait l’export) ni des contenus publiés par le client. Sa responsabilité, toutes causes confondues, est limitée aux sommes payées par le client au cours des 12 mois précédant le fait générateur.',
      ],
    },
    {
      title: 'Droit applicable',
      paragraphs: [
        'Les présentes conditions sont soumises au droit français. En cas de litige, les parties recherchent d’abord une solution amiable ; à défaut, le litige est porté devant les tribunaux compétents du ressort du siège social de l’éditeur.',
      ],
    },
  ],
};
