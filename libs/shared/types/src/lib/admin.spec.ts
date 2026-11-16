import { promoDiscount } from './admin';

describe('promoDiscount', () => {
  it('mensuel : retire la différence chaque mois, pendant la durée de l’offre', () => {
    expect(promoDiscount({ plan: 'pro', interval: 'MONTH', priceCents: 100, months: 3 })).toEqual({
      amountOffCents: 5800,
      repeatMonths: 3,
    });
  });

  it('annuel : retire en une fois la remise des premiers mois', () => {
    // Essentiel annuel : 290 € l'année, soit 72,50 € les 3 mois ; 3 mois à 1 € = 69,50 € retirés.
    expect(
      promoDiscount({ plan: 'essentiel', interval: 'YEAR', priceCents: 100, months: 3 }),
    ).toEqual({ amountOffCents: 6950, repeatMonths: null });
  });

  it('refuse une offre qui n’est pas une remise', () => {
    expect(
      promoDiscount({ plan: 'essentiel', interval: 'MONTH', priceCents: 2900, months: 1 }),
    ).toBeNull();
  });
});
