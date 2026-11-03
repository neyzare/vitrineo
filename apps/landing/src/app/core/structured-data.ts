import { PLAN_DETAILS, PLAN_IDS, PLAN_MONTHLY_PRICE_CENTS } from '@weboria/shared-types';
import { FAQ_ITEMS } from '../sections/faq-items';
import { HIGHLIGHTS } from '../sections/pricing';
import type { LandingEnv } from './landing-env';

/**
 * Données structurées de l'accueil : organisation, offre (trois formules, prix HT mensuels) et
 * FAQ. Une offre ne décrit que ce qui existe déjà (les points « Bientôt » en sont exclus).
 */
export function homeJsonLd(env: LandingEnv): object[] {
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: 'Weboria',
      url: `${env.siteUrl}/`,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'Weboria',
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web',
      description:
        'Sites vitrines clés en main pour les indépendants : rédaction par l’IA, nom de domaine, hébergement et maintenance ; suivi des demandes de clients avec la formule Pro.',
      url: `${env.siteUrl}/`,
      offers: PLAN_IDS.map((plan) => {
        const price = (PLAN_MONTHLY_PRICE_CENTS[plan] / 100).toFixed(2);
        return {
          '@type': 'Offer',
          name: PLAN_DETAILS[plan].label,
          description: HIGHLIGHTS[plan]
            .filter((item) => !item.soon)
            .map((item) => item.text)
            .join(', '),
          price,
          priceCurrency: 'EUR',
          priceSpecification: {
            '@type': 'UnitPriceSpecification',
            price,
            priceCurrency: 'EUR',
            valueAddedTaxIncluded: false,
            unitCode: 'MON',
            referenceQuantity: { '@type': 'QuantitativeValue', value: 1, unitCode: 'MON' },
          },
          url: `${env.siteUrl}/#tarifs`,
        };
      }),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: FAQ_ITEMS.map((item) => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: { '@type': 'Answer', text: item.answer },
      })),
    },
  ];
}
