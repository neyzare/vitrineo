import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { LANDING_ENV } from '../core/landing-env';
import { Seo } from '../core/seo';
import { homeJsonLd } from '../core/structured-data';
import { DashboardFeatures } from '../sections/dashboard-features';
import { Faq } from '../sections/faq';
import { FinalCta } from '../sections/final-cta';
import { Hero } from '../sections/hero';
import { Pricing } from '../sections/pricing';
import { SocialProof } from '../sections/social-proof';
import { Steps } from '../sections/steps';
import { Testimonial } from '../sections/testimonial';
import { Trades } from '../sections/trades';

/** Page d'accueil de Weboria (maquette Main), pré-rendue au build. */
@Component({
  selector: 'vl-home-page',
  imports: [
    DashboardFeatures,
    Faq,
    FinalCta,
    Hero,
    Pricing,
    SocialProof,
    Steps,
    Testimonial,
    Trades,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <vl-hero />
    <vl-social-proof />
    <vl-steps />
    <vl-trades />
    <vl-dashboard-features />
    <vl-pricing />
    <vl-testimonial />
    <vl-faq />
    <vl-final-cta />
  `,
})
export class HomePage {
  constructor() {
    inject(Seo).apply({
      title: 'Weboria : votre site pro en ligne en 10 minutes',
      description:
        'Choisissez votre métier, l’IA rédige vos textes, vous choisissez votre nom de domaine. Hébergement et maintenance inclus dès 29 € HT par mois, suivi de vos demandes de clients avec la formule Pro.',
      path: '/',
      jsonLd: homeJsonLd(inject(LANDING_ENV)),
    });
  }
}
