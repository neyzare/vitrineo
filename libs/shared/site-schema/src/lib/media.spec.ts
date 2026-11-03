import { siteContentSchema } from './site-content.schema';
import { contentMedia, mediaHostMatcher, siteMediaPrefix, withoutForeignMedia } from './media';
import { plumberModernContent } from './templates';

const image = (url: string) => ({ url, alt: '', width: 800, height: 600 });

function contentWithImages(hero: string, gallery: string[]) {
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
  return siteContentSchema.parse({
    ...base,
    sections: base.sections.map((section) =>
      section.type === 'hero'
        ? { ...section, image: image(hero) }
        : section.type === 'gallery'
          ? { ...section, items: gallery.map((url) => ({ image: image(url) })) }
          : section,
    ),
  });
}

describe('withoutForeignMedia', () => {
  it('ne garde que les images du stockage Weboria', () => {
    const content = contentWithImages('https://pixel.tiers.com/a.jpg', [
      'https://media.weboria.fr/a.jpg',
      'https://tiers.com/b.jpg',
    ]);
    const cleaned = withoutForeignMedia(content, mediaHostMatcher('https://media.weboria.fr'));
    expect(cleaned.sections.find((s) => s.type === 'hero')).not.toHaveProperty('image.url');
    const gallery = cleaned.sections.find((s) => s.type === 'gallery');
    expect(gallery?.type === 'gallery' && gallery.items.map((i) => i.image.url)).toEqual([
      'https://media.weboria.fr/a.jpg',
    ]);
  });

  it('refuse toute image sans stockage de médias configuré', () => {
    expect(mediaHostMatcher(undefined)('https://media.weboria.fr/a.jpg')).toBe(false);
  });
});

describe('mediaHostMatcher', () => {
  const publicUrl = 'https://s3.weboria.fr/weboria-media/';

  it('vérifie le chemin du stockage, pas seulement l’hôte', () => {
    const allowed = mediaHostMatcher(publicUrl);
    expect(allowed('https://s3.weboria.fr/weboria-media/sites/a/1.webp')).toBe(true);
    expect(allowed('https://s3.weboria.fr/autre-bucket/sites/a/1.webp')).toBe(false);
    expect(allowed('http://s3.weboria.fr/weboria-media/sites/a/1.webp')).toBe(false);
  });

  it('limite au dossier du site quand il est donné', () => {
    const allowed = mediaHostMatcher(publicUrl, 'site-a');
    expect(siteMediaPrefix(publicUrl, 'site-a')).toBe(
      'https://s3.weboria.fr/weboria-media/sites/site-a/',
    );
    expect(allowed('https://s3.weboria.fr/weboria-media/sites/site-a/1.webp')).toBe(true);
    expect(allowed('https://s3.weboria.fr/weboria-media/sites/site-b/1.webp')).toBe(false);
    expect(allowed('https://s3.weboria.fr/weboria-media/sites/site-a/../site-b/1.webp')).toBe(
      false,
    );
  });

  it.each([
    'sites/site-a/%2e%2e/site-b/1.webp',
    'sites/site-a/.%2E/site-b/1.webp',
    'sites/site-a/..\\site-b/1.webp',
    'sites/site-a/..%2fsite-b/1.webp',
    'sites/site-a/%2e%2e/%2e%2e/%2e%2e/autre-bucket/pixel.gif',
    'sites/site-a/./1.webp',
    'sites/site-a/1.webp?x=1',
    'sites/site-a/1.webp#x',
  ])('refuse un chemin que le navigateur réécrirait : %s', (path) => {
    const allowed = mediaHostMatcher(publicUrl, 'site-a');
    expect(allowed(`https://s3.weboria.fr/weboria-media/${path}`)).toBe(false);
  });

  it('accepte le stockage local en http, jamais un autre hôte en http', () => {
    const local = mediaHostMatcher('http://localhost:9000/weboria-media', 'site-a');
    expect(local('http://localhost:9000/weboria-media/sites/site-a/1.webp')).toBe(true);
    const remote = mediaHostMatcher('http://s3.example.com/weboria-media');
    expect(remote('http://s3.example.com/weboria-media/sites/site-a/1.webp')).toBe(false);
  });
});

describe('contentMedia', () => {
  it('liste les images du héros, des services et des réalisations', () => {
    const content = contentWithImages('https://a.fr/1.webp', ['https://a.fr/2.webp']);
    expect(contentMedia(content).map((media) => media.url)).toEqual([
      'https://a.fr/1.webp',
      'https://a.fr/2.webp',
    ]);
  });
});
