import type { Business, SiteContentInput } from '../site-content.schema';
import { SITE_CONTENT_VERSION } from '../site-content.schema';

/**
 * Ce que l'artisan renseigne à l'onboarding ; le reste est rédigé par le template (puis l'IA).
 * Aucune promesse n'est affichée sans réponse explicite (pratique commerciale trompeuse,
 * C. conso. L121-4) : label RGE, délai d'intervention, urgences, devis gratuit.
 */
export interface PlumberTemplateInput {
  business: Business;
  /** Communes desservies, la ville principale en premier. */
  cities: string[];
  /** Qualification RGE déclarée par l'artisan. */
  rge?: boolean;
  /** Service d'urgence 7 jours sur 7 proposé. */
  emergency247?: boolean;
  /** Délai d'intervention annoncé par l'artisan (« 1 h »), s'il en annonce un. */
  interventionDelay?: string;
  /** Devis gratuit proposé. */
  freeQuote?: boolean;
}

/**
 * Template « Moderne » du métier plombier (maquette AppMonSite) : héros avec appel, services,
 * urgences (désactivées par défaut), réalisations, avis, zone d'intervention, contact et
 * mentions légales.
 */
export function plumberModernContent({
  business,
  cities,
  rge = false,
  emergency247 = false,
  interventionDelay,
  freeQuote = false,
}: PlumberTemplateInput): SiteContentInput {
  const city = cities[0] ?? business.address.city;
  const highlights = [...(rge ? ['Artisan RGE'] : []), ...(freeQuote ? ['Devis gratuit'] : [])];
  return {
    version: SITE_CONTENT_VERSION,
    business,
    seo: {
      title: `${business.name}, plombier à ${city}`,
      description: `Plombier à ${city} et alentours : dépannage${emergency247 ? ' 7j/7' : ''}, chauffe-eau, salle de bain.${freeQuote ? ' Devis gratuit.' : ''} Contactez-nous pour votre projet.`,
    },
    sections: [
      {
        id: 'accueil',
        type: 'hero',
        enabled: true,
        badge: interventionDelay
          ? `Intervention en ${interventionDelay} sur ${city} et alentours`
          : `Plombier à ${city} et alentours`,
        title: emergency247
          ? 'Votre plombier de confiance, 7 jours sur 7'
          : `Votre plombier à ${city}`,
        subtitle: `Dépannage, chauffe-eau, salle de bain : ${freeQuote ? 'devis gratuit, ' : ''}un interlocuteur unique du devis à la fin du chantier.`,
        primaryCta: freeQuote ? 'Demander un devis gratuit' : 'Demander un devis',
        secondaryCta: 'Appeler maintenant',
        highlights,
      },
      {
        id: 'services',
        type: 'services',
        enabled: true,
        title: 'Nos services',
        items: [
          {
            title: 'Dépannage et fuites',
            description: 'Fuites, canalisations bouchées, recherche de fuite.',
          },
          {
            title: 'Chauffe-eau et ballons',
            description: 'Installation, remplacement et entretien.',
          },
          { title: 'Salle de bain', description: 'Rénovation et remplacement des équipements.' },
        ],
      },
      {
        id: 'urgences',
        type: 'emergency',
        enabled: emergency247,
        title: 'Urgences 7j/7',
        text: `Fuite, dégât des eaux, WC bouché : nous intervenons 7 jours sur 7 sur ${city} et alentours.`,
      },
      {
        id: 'atouts',
        type: 'benefits',
        enabled: true,
        title: 'Pourquoi nous appeler',
        items: [
          {
            title: 'Un devis avant de commencer',
            text: 'Le prix est annoncé et accepté avant toute intervention.',
          },
          {
            title: 'Un chantier laissé propre',
            text: 'Sols protégés, gravats emportés, pièce rendue comme à l’arrivée.',
          },
          {
            title: 'Un seul interlocuteur',
            text: 'La personne qui vous répond est celle qui vient chez vous.',
          },
        ],
      },
      {
        id: 'deroule',
        type: 'process',
        enabled: true,
        title: 'Comment ça se passe',
        steps: [
          {
            title: 'Vous décrivez le problème',
            text: 'Par téléphone ou avec le formulaire, photos bienvenues.',
          },
          { title: 'Nous chiffrons', text: 'Vous recevez un devis clair, sans engagement.' },
          { title: 'Nous intervenons', text: 'À la date convenue, avec le matériel nécessaire.' },
        ],
      },
      { id: 'realisations', type: 'gallery', enabled: true, title: 'Nos réalisations', items: [] },
      {
        id: 'avis',
        type: 'reviews',
        enabled: true,
        title: 'Ils nous font confiance',
        items: [],
      },
      {
        id: 'zone',
        type: 'area',
        enabled: true,
        title: 'Zone d’intervention',
        text: `Nous intervenons à ${city} et dans les communes voisines.`,
        cities,
      },
      {
        id: 'faq',
        type: 'faq',
        enabled: true,
        title: 'Questions fréquentes',
        items: [
          {
            question: 'Le devis est-il payant ?',
            answer: 'Non. Le devis est gratuit et vous le recevez avant toute intervention.',
          },
          {
            question: 'Que faire en attendant en cas de fuite ?',
            answer:
              'Coupez l’arrivée d’eau au compteur, puis appelez-nous : nous vous guidons au téléphone.',
          },
          {
            question: 'Dans quelles communes vous déplacez-vous ?',
            answer: `Nous intervenons à ${city} et dans les communes listées plus haut.`,
          },
        ],
      },
      {
        id: 'contact',
        type: 'contact',
        enabled: true,
        title: 'Contact et devis',
        text: `Décrivez votre besoin : nous vous rappelons rapidement${freeQuote ? ' avec un devis gratuit' : ''}.`,
      },
      { id: 'mentions-legales', type: 'legal', enabled: true },
    ],
  };
}
