import { safeRedirect } from './redirect';

describe('safeRedirect', () => {
  it.each([
    ['/prospects?page=2', '/prospects?page=2'],
    [undefined, '/'],
    ['https://pirate.example', '/'],
    ['//pirate.example', '/'],
    ['/\\pirate.example', '/'],
  ])('%s → %s', (value, expected) => {
    expect(safeRedirect(value)).toBe(expected);
  });
});
