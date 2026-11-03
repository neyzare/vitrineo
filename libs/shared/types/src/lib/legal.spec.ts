import { LEGAL_NOTICE, PRIVACY_POLICY, TERMS_OF_SALE } from './legal';
import { PLAN_MONTHLY_PRICE_CENTS } from './plans';

describe('documents juridiques', () => {
  it('reprennent les prix réels des formules dans les CGV', () => {
    const offers = TERMS_OF_SALE.sections.find((section) => section.title === 'Formules et prix');
    const items = offers?.items ?? [];
    for (const cents of Object.values(PLAN_MONTHLY_PRICE_CENTS)) {
      expect(items.some((item) => item.includes(`${cents / 100} € HT par mois`))).toBe(true);
    }
  });

  it('incluent dans Premium les pages par ville et la prise de rendez-vous, en service', () => {
    const offers = TERMS_OF_SALE.sections.find((section) => section.title === 'Formules et prix');
    const premium = offers?.items?.find((item) => item.startsWith('Premium'));
    expect(premium).toMatch(/pages par ville/);
    expect(premium).toMatch(/prise de rendez-vous/);
    expect(premium).not.toMatch(/à venir/);
  });

  it('ont un titre, une date et au moins une section', () => {
    for (const document of [PRIVACY_POLICY, LEGAL_NOTICE, TERMS_OF_SALE]) {
      expect(document.title).not.toBe('');
      expect(document.updatedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(document.sections.length).toBeGreaterThan(0);
    }
  });
});
