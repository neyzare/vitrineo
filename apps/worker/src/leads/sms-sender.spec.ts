import { toInternationalNumber } from './sms-sender';

describe('toInternationalNumber', () => {
  it.each([
    ['06 45 78 12 90', '33645781290'],
    ['+33 (0)6 45 78 12 90', '33645781290'],
    ['+33 6 45 78 12 90', '33645781290'],
    ['0033645781290', '33645781290'],
    ['12', null],
  ])('%s → %s', (phone, expected) => {
    expect(toInternationalNumber(phone)).toBe(expected);
  });
});
