import { telHref } from './lead-row';

describe('telHref', () => {
  it.each([
    ['06 39 98 00 01', 'tel:0639980001'],
    ['+33 (0)6 39 98 00 01', 'tel:+33639980001'],
    ['02.38.12.34.56', 'tel:0238123456'],
    ['', null],
    [null, null],
  ])('%s → %s', (phone, expected) => {
    expect(telHref(phone)).toBe(expected);
  });
});
