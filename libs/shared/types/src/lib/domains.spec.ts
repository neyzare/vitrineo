import { normalizeCustomHostname } from './domains';

describe('normalizeCustomHostname', () => {
  it('garde le nom de domaine, sans schéma, chemin, port ni www.', () => {
    expect(normalizeCustomHostname('https://www.Plomberie-Martin.fr/contact')).toBe(
      'plomberie-martin.fr',
    );
    expect(normalizeCustomHostname(' plomberie-martin.fr:443 ')).toBe('plomberie-martin.fr');
    expect(normalizeCustomHostname('site.plomberie-martin.fr.')).toBe('site.plomberie-martin.fr');
  });

  it('convertit les accents en punycode', () => {
    expect(normalizeCustomHostname('boulangerie-élise.fr')).toBe('xn--boulangerie-lise-mqb.fr');
  });

  it('refuse les IP, les noms sans extension et les saisies vides', () => {
    for (const input of [
      '192.168.1.1',
      'localhost',
      'plomberie',
      '',
      '   ',
      'a..fr',
      'mon site.fr',
    ]) {
      expect(normalizeCustomHostname(input)).toBeNull();
    }
  });
});
