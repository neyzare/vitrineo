import { siteContentSchema } from './site-content.schema';
import { mediaHostMatcher, withoutForeignMedia } from './media';
import { plumberModernContent } from './templates';

const image = (url: string) => ({ url, alt: '', width: 800, height: 600 });

describe('withoutForeignMedia', () => {
  it('ne garde que les images du stockage Vitrio', () => {
    const base = plumberModernContent({
      business: {
        name: 'Test',
        phone: '02 38 12 34 56',
        address: { street: '1 rue', postalCode: '45000', city: 'Orléans' },
        hours: [],
        legal: { legalName: 'Test', legalForm: 'EI', siret: '12345678900012', director: 'Test' },
      },
      cities: ['Orléans'],
    });
    const content = siteContentSchema.parse({
      ...base,
      sections: base.sections.map((section) =>
        section.type === 'hero'
          ? { ...section, image: image('https://pixel.tiers.com/a.jpg') }
          : section.type === 'gallery'
            ? {
                ...section,
                items: [
                  { image: image('https://media.vitrio.fr/a.jpg') },
                  { image: image('https://tiers.com/b.jpg') },
                ],
              }
            : section,
      ),
    });
    const cleaned = withoutForeignMedia(content, mediaHostMatcher('https://media.vitrio.fr'));
    expect(cleaned.sections.find((s) => s.type === 'hero')).not.toHaveProperty('image.url');
    const gallery = cleaned.sections.find((s) => s.type === 'gallery');
    expect(gallery?.type === 'gallery' && gallery.items.map((i) => i.image.url)).toEqual([
      'https://media.vitrio.fr/a.jpg',
    ]);
  });

  it('refuse toute image sans hôte de médias configuré', () => {
    expect(mediaHostMatcher(undefined)('https://media.vitrio.fr/a.jpg')).toBe(false);
  });
});
