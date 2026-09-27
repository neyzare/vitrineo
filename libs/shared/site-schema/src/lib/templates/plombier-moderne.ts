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
