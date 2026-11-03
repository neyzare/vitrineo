import { pickSearchConsoleProperty } from './search-console-property';

const owner = (siteUrl: string) => ({ siteUrl, permissionLevel: 'siteOwner' });

describe('pickSearchConsoleProperty', () => {
  it('préfère la propriété de domaine qui couvre le site', () => {
    expect(
      pickSearchConsoleProperty(
        [owner('https://www.plomberie-martin.fr/'), owner('sc-domain:plomberie-martin.fr')],
        ['www.plomberie-martin.fr'],
      ),
    ).toBe('sc-domain:plomberie-martin.fr');
  });

  it('prend sinon la propriété préfixe d’URL, https d’abord', () => {
    expect(
      pickSearchConsoleProperty(
        [owner('http://plomberie-martin.fr/'), owner('https://plomberie-martin.fr/')],
        ['plomberie-martin.fr'],
      ),
    ).toBe('https://plomberie-martin.fr/');
  });

  it('ne prend jamais un domaine parent (sous-domaines de la plateforme)', () => {
    expect(
      pickSearchConsoleProperty([owner('sc-domain:weboria.fr')], ['plomberie-martin.weboria.fr']),
    ).toBeNull();
  });

  it('ignore les propriétés d’autres domaines et celles non validées', () => {
    expect(
      pickSearchConsoleProperty(
        [
          owner('sc-domain:martin.fr'),
          owner('sc-domain:autre-plomberie-martin.fr'),
          { siteUrl: 'sc-domain:plomberie-martin.fr', permissionLevel: 'siteUnverifiedUser' },
        ],
        ['plomberie-martin.fr'],
      ),
    ).toBeNull();
  });
});
