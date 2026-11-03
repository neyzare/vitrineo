import { withoutQuery } from './monitoring';

describe('suivi des erreurs', () => {
  it('retire la query et le fragment des adresses envoyées à Sentry', () => {
    expect(withoutQuery('/invitation?jeton=secret')).toBe('/invitation');
    expect(withoutQuery('https://app.weboria.fr/reinitialiser-mot-de-passe?token=x#a')).toBe(
      'https://app.weboria.fr/reinitialiser-mot-de-passe',
    );
    expect(withoutQuery('/prospects')).toBe('/prospects');
  });
});
