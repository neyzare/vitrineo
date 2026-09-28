import { percentShares } from './shares';

describe('percentShares', () => {
  it('arrondit pour que la somme fasse 100', () => {
    expect(percentShares([1, 1, 1])).toEqual([34, 33, 33]);
    expect(percentShares([71, 24, 5])).toEqual([71, 24, 5]);
    expect(percentShares([0, 0])).toEqual([0, 0]);
  });
});
