import {
  cityPagePath,
  cityPagesChanged,
  cityPagesInput,
  citySlug,
  defaultCityPage,
  suggestedCities,
  visibleCityPages,
  withSlugs,
} from './city-pages';
import { siteModel } from './models';
import { modelSampleContent } from './model-sample';
import { siteContentSchema } from './site-content.schema';

function sample() {
  const model = siteModel('socle');
  if (!model) throw new Error('socle');
  return modelSampleContent(model);
}

describe('pages par ville', () => {
  it('donne une adresse propre à chaque ville', () => {
    expect(citySlug('Saint-Cyr-sur-Loire')).toBe('saint-cyr-sur-loire');
    expect(citySlug('Joué-lès-Tours')).toBe('joue-les-tours');
    expect(citySlug("L'Haÿ-les-Roses")).toBe('l-hay-les-roses');
    expect(citySlug('  ')).toBeNull();
    expect(cityPagePath({ slug: 'amboise' })).toBe('ville/amboise');
  });

  it('ne sert les pages qu’avec le droit de la formule', () => {
    const content = sample();
    const page = defaultCityPage(content, 'plombier', 'Amboise');
    if (!page) throw new Error('page');
    const withPage = { ...content, cityPages: [page] };
    expect(visibleCityPages(withPage, true)).toHaveLength(1);
    expect(visibleCityPages(withPage, false)).toHaveLength(0);
    expect(cityPagesChanged(content, withPage)).toBe(true);
    expect(cityPagesChanged(withPage, withPage)).toBe(false);
  });

  it('crée une page simple valide, et refuse deux pages pour la même ville', () => {
    const content = sample();
    const page = defaultCityPage(content, 'plombier', 'Amboise');
    expect(page?.title).toBe('Plombier à Amboise');
    expect(siteContentSchema.safeParse({ ...content, cityPages: [page] }).success).toBe(true);
    expect(siteContentSchema.safeParse({ ...content, cityPages: [page, page] }).success).toBe(
      false,
    );
  });

  it('propose les villes de la zone, sans celle du siège', () => {
    const content = sample();
    const area = content.sections.find((section) => section.type === 'area');
    if (area?.type !== 'area') throw new Error('area');
    area.cities = ['Tours', 'Amboise', 'Amboise', 'Joué-lès-Tours'];
    expect(suggestedCities(content)).toEqual(['Amboise', 'Joué-lès-Tours']);
  });

  it('prépare les données de l’IA sans coordonnées, et pose les adresses des pages', () => {
    const input = cityPagesInput(sample(), 'plombier', ['Amboise']);
    expect(JSON.stringify(input)).not.toMatch(/02 00|place de l/);
    expect(input).toMatchObject({ noun: 'plombier', baseCity: 'Tours', cities: ['Amboise'] });
    const pages = withSlugs({
      pages: [
        {
          city: 'Joué-lès-Tours',
          title: 'Plombier à Joué-lès-Tours',
          intro: 'Texte.',
          seo: { title: 'Plombier à Joué-lès-Tours', description: 'Description.' },
        },
      ],
    });
    expect(pages[0]?.slug).toBe('joue-les-tours');
  });
});
