import {
  effectivePlan,
  hasFeature,
  PLAN_IDS,
  PLAN_MONTHLY_PRICE_CENTS,
  PLAN_PRICE_CENTS,
  planFor,
  stripeLookupKey,
} from './plans';
import { OFFERED_SITE_STYLES, styleAllowed, stylePlan } from './site-editor';

describe('plans', () => {
  it('définit un prix pour chaque formule, l’annuel offrant 2 mois', () => {
    for (const plan of PLAN_IDS) {
      expect(PLAN_MONTHLY_PRICE_CENTS[plan]).toBeGreaterThan(0);
      expect(PLAN_PRICE_CENTS[plan].MONTH).toBe(PLAN_MONTHLY_PRICE_CENTS[plan]);
      expect(PLAN_PRICE_CENTS[plan].YEAR).toBe(PLAN_MONTHLY_PRICE_CENTS[plan] * 10);
    }
  });

  it('réserve les prospects et les conseils aux formules Pro et plus', () => {
    expect(hasFeature('essentiel', 'leads')).toBe(false);
    expect(hasFeature('pro', 'leads')).toBe(true);
    expect(hasFeature('pro', 'cityPages')).toBe(false);
    expect(hasFeature('premium', 'cityPages')).toBe(true);
    expect(hasFeature(null, 'leads')).toBe(false);
    expect(planFor('leads')).toBe('pro');
    expect(planFor('appointments')).toBe('premium');
  });

  it('ne donne les droits que d’un abonnement actif, en essai ou en relance', () => {
    expect(effectivePlan({ plan: 'pro', status: 'ACTIVE' }, 'essentiel')).toBe('pro');
    expect(effectivePlan({ plan: 'pro', status: 'PAST_DUE' }, null)).toBe('pro');
    expect(effectivePlan({ plan: 'pro', status: 'CANCELED' }, 'pro')).toBeNull();
    expect(effectivePlan({ plan: 'pro', status: 'UNPAID' }, 'pro')).toBeNull();
    // Sans abonnement (mise en ligne sans paiement) : la formule choisie à l'inscription.
    expect(effectivePlan(null, 'premium')).toBe('premium');
  });

  it('nomme les prix Stripe de façon stable', () => {
    expect(stripeLookupKey('pro', 'YEAR')).toBe('weboria_pro_yearly');
  });
});

describe('styles par formule', () => {
  it('réserve chaque style à sa formule, la formule inconnue n’a que l’Essentiel', () => {
    expect(styleAllowed('SOCLE', null)).toBe(true);
    expect(styleAllowed('EDITORIAL', 'essentiel')).toBe(false);
    expect(styleAllowed('EDITORIAL', 'pro')).toBe(true);
    expect(styleAllowed('PRESTIGE', 'pro')).toBe(false);
    expect(styleAllowed('PRESTIGE', 'premium')).toBe(true);
    expect(OFFERED_SITE_STYLES.map(stylePlan)).toEqual([
      ...Array<string>(3).fill('essentiel'),
      ...Array<string>(3).fill('pro'),
      ...Array<string>(3).fill('premium'),
    ]);
  });
});
