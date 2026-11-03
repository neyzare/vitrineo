import type { CityPagesInput } from '@weboria/site-schema';
import { checkCityPages } from './city-pages.service';

const INPUT: CityPagesInput = {
  trade: 'plombier',
  noun: 'plombier',
  businessName: 'Plomberie Morel',
  baseCity: 'Tours',
  services: [{ title: 'Dépannage', description: 'Fuites et pannes.' }],
  cities: ['Amboise', 'Joué-lès-Tours'],
};

function page(city: string, intro: string) {
  return {
    city,
    title: `Plombier à ${city}`,
    intro,
    seo: { title: `Plombier à ${city}`, description: `Plombier à ${city}, dépannage.` },
  };
}

describe('contrôle des pages par ville rédigées', () => {
  it('accepte une page par ville, dans l’ordre, aux textes distincts', () => {
    const reply = {
      pages: [
        page('Amboise', 'À Amboise, les maisons anciennes demandent un entretien attentif.'),
        page('Joué-lès-Tours', 'Les habitants de Joué-lès-Tours nous appellent pour leurs fuites.'),
      ],
    };
    expect(checkCityPages(JSON.stringify(reply), INPUT).ok).toBe(true);
  });

  it('refuse un ordre différent, des coordonnées et des textes recopiés', () => {
    const same = 'Votre plombier intervient rapidement chez vous pour toutes vos réparations.';
    const reply = {
      pages: [page('Joué-lès-Tours', same), page('Amboise', `${same} Appelez le 02 47 00 00 00.`)],
    };
    const result = checkCityPages(JSON.stringify(reply), INPUT);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toContain('dans l’ordre');
    expect(result.errors).toContain('numéro de téléphone');
    expect(result.errors).toContain('différente');
  });

  it('refuse une réponse qui n’est pas du JSON', () => {
    expect(checkCityPages('pas du json', INPUT).ok).toBe(false);
  });
});
