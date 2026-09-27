import type { Business, SiteContentInput } from '../site-content.schema';
import { SITE_CONTENT_VERSION } from '../site-content.schema';

/** Ce que l'artisan renseigne à l'onboarding ; le reste est rédigé par le template (puis l'IA). */
export interface PlumberTemplateInput {
  business: Business;
  /** Communes desservies, la ville principale en premier. */
  cities: string[];
}

/**
 * Template « Moderne » du métier plombier (maquette AppMonSite) : héros avec appel, services,
 * urgences (désactivées par défaut), réalisations, avis, zone d'intervention, contact et
 * mentions légales.
 */
export function plumberModernContent({ business, cities }: PlumberTemplateInput): SiteContentInput {
  const city = cities[0] ?? business.address.city;
  return {
    version: SITE_CONTENT_VERSION,
    business,
    seo: {
      title: `${business.name}, plombier à ${city}`,
      description: `Plombier à ${city} et alentours : dépannage 7j/7, chauffe-eau, salle de bain. Devis gratuit sous 24 h et prix annoncés à l’avance.`,
    },
    sections: [
      {
        id: 'accueil',
        type: 'hero',
        enabled: true,
        badge: `Intervention en 1 h sur ${city} et alentours`,
        title: 'Votre plombier de confiance, 7 jours sur 7',
        subtitle:
          'Dépannage, chauffe-eau, salle de bain : devis gratuit sous 24 h et prix annoncés à l’avance.',
        primaryCta: 'Demander un devis gratuit',
        secondaryCta: 'Appeler maintenant',
        highlights: ['Artisan RGE', 'Devis gratuit'],
      },
      {
        id: 'services',
        type: 'services',
        enabled: true,
        title: 'Nos services',
        items: [
          {
            title: 'Dépannage et fuites',
            description: 'Intervention rapide, recherche de fuite sans casse.',
          },
          {
            title: 'Chauffe-eau et ballons',
            description: 'Remplacement, entretien, thermodynamique.',
          },
          { title: 'Salle de bain', description: 'Rénovation complète, accessibilité PMR.' },
        ],
      },
      {
        id: 'urgences',
        type: 'emergency',
        enabled: false,
        title: 'Urgences 7j/7',
        text: `Fuite, dégât des eaux, WC bouché : nous intervenons 7 jours sur 7 sur ${city} et alentours.`,
      },
      { id: 'realisations', type: 'gallery', enabled: true, title: 'Nos réalisations', items: [] },
      {
        id: 'avis',
        type: 'reviews',
        enabled: true,
        title: 'Ils nous font confiance',
        rating: 0,
        count: 0,
        sourceLabel: 'Google',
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
        text: 'Décrivez votre besoin : nous vous rappelons rapidement avec un devis gratuit.',
      },
      { id: 'mentions-legales', type: 'legal', enabled: true },
    ],
  };
}
