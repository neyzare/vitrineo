import { OTHER_KEY, sitePageLabel, statPath } from './analytics';

describe('chemins des statistiques', () => {
  it('garde les pages connues et regroupe les autres', () => {
    expect(statPath('/')).toBe('/');
    expect(statPath('/mentions-legales/')).toBe('/mentions-legales');
    // Pages d'un site multipage : gardées si l'adresse a le format d'une page.
    expect(statPath('/zone-intervention/')).toBe('/zone-intervention');
    expect(statPath('/Page_Inventee')).toBe(OTHER_KEY);
    expect(statPath('/a/b')).toBe(OTHER_KEY);
    expect(statPath('/__proto__')).toBe(OTHER_KEY);
  });

  it('donne un libellé lisible', () => {
    expect(sitePageLabel('/')).toBe('Accueil');
    expect(sitePageLabel(OTHER_KEY)).toBe('Autres pages');
    expect(sitePageLabel('/zone-intervention')).toBe('Zone intervention');
  });
});
