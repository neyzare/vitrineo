import { PLAN_DETAILS, PLAN_IDS, PLAN_MONTHLY_PRICE_CENTS } from '@vitrio/shared-types';
import { FAQ_ITEMS } from '../sections/faq-items';
import type { LandingEnv } from './landing-env';

/** Données structurées de l'accueil : organisation, offre (trois formules) et FAQ. */
export function homeJsonLd(env: LandingEnv): object[] {
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: 'Vitrio',
      url: `${env.siteUrl}/`,
      logo: `${env.siteUrl}/og-image.png`,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'Vitrio',
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web',
      description:
        'Sites vitrines clés en main pour les indépendants : rédaction par l’IA, nom de domaine, hébergement, maintenance et suivi des demandes de clients.',
      url: `${env.siteUrl}/`,
      offers: PLAN_IDS.map((plan) => ({
        '@type': 'Offer',
        name: PLAN_DETAILS[plan].label,
        description: PLAN_DETAILS[plan].description,
        price: (PLAN_MONTHLY_PRICE_CENTS[plan] / 100).toFixed(2),
        priceCurrency: 'EUR',
        url: `${env.siteUrl}/#tarifs`,
      })),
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
