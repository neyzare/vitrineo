import { PLAN_IDS, PLAN_MONTHLY_PRICE_CENTS } from './plans';

describe('plans', () => {
  it('définit un prix pour chaque formule', () => {
    for (const plan of PLAN_IDS) {
      expect(PLAN_MONTHLY_PRICE_CENTS[plan]).toBeGreaterThan(0);
    }
  });
});
