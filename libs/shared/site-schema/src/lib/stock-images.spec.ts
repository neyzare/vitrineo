import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { placedMedia, stockMediaMatcher, withoutForeignMedia } from './media';
import {
  type ActivityStep,
  activityStepSchema,
  buildOnboardingContent,
  type LegalAnswers,
  legalAnswersSchema,
  styleStepSchema,
} from './onboarding';
import { STOCK_IMAGES } from './stock-images';
import { TRADE_IDS } from './trades';

const S3 = 'https://media.weboria.fr';
const stock = stockMediaMatcher(S3);
const activity: ActivityStep = activityStepSchema.parse({
  businessName: 'Plomberie Test',
  phone: '02 38 12 34 56',
  zone: 'Orléans',
  services: ['Dépannage', 'Chauffe-eau', 'Salle de bain'],
  emergency: false,
});
const legal: LegalAnswers = legalAnswersSchema.parse({
  siret: '732 829 320 00074',
  legalName: 'Test',
  legalForm: 'EI',
  director: 'Test',
  street: '1 rue',
  postalCode: '45000',
  city: 'Orléans',
});

function build(photos: 0 | 3 | 6, services = activity.services) {
  const style = styleStepSchema.parse({
    style: 'MODERN',
    primaryColor: '#0B3B33',
    font: 'MODERN',
    photos,
  });
  return buildOnboardingContent(
    { trade: { trade: 'plombier' }, activity: { ...activity, services }, legal, style },
    null,
    { stockBaseUrl: S3 },
  );
}

const bankPhotos = (photos: 0 | 3 | 6, services?: string[]) =>
  placedMedia(build(photos, services)).ambiance.filter((media) => stock(media.url));

describe('banque de photos d’ambiance', () => {
  it('a 8 photos par métier, chacune avec un texte alternatif', () => {
    for (const trade of TRADE_IDS) {
      expect(STOCK_IMAGES[trade]).toHaveLength(8);
      for (const image of STOCK_IMAGES[trade]) expect(image.alt.length).toBeGreaterThan(5);
    }
  });

  it('suit le manifeste de l’import (fichier, texte alternatif, dimensions, licence)', () => {
    const manifest = JSON.parse(
      readFileSync(join(__dirname, '../../../../../tools/stock/manifest.json'), 'utf8'),
    ) as Record<
      string,
      { file: string; alt: string; width: number; height: number; license: string }[]
    >;
    for (const trade of TRADE_IDS) {
      const entries = manifest[trade] ?? [];
      expect(entries.map(({ file, alt, width, height }) => ({ file, alt, width, height }))).toEqual(
        STOCK_IMAGES[trade],
      );
      for (const entry of entries) expect(['CC0', 'PDM']).toContain(entry.license);
    }
  });

  it('« Aucune » par défaut : aucune photo de la banque', () => {
    expect(
      styleStepSchema.parse({ style: 'MODERN', primaryColor: '#0B3B33', font: 'MODERN' }).photos,
    ).toBe(0);
    expect(bankPhotos(0)).toHaveLength(0);
  });

  it('3 photos : exactement 3, l’en-tête puis les services', () => {
    expect(bankPhotos(3)).toHaveLength(3);
    const hero = build(3).sections.find((section) => section.type === 'hero');
    expect(hero?.type === 'hero' && hero.image?.url).toBe(`${S3}/stock/plombier/01.webp`);
  });

  it('ne place que ce qui a un emplacement (un seul service : 2 photos sur 6)', () => {
    expect(bankPhotos(6, ['Dépannage'])).toHaveLength(2);
  });

  it('n’accepte que les adresses exactes du catalogue, jamais dans la galerie', () => {
    expect(stock(`${S3}/stock/plombier/01.webp`)).toBe(true);
    expect(stock(`${S3}/stock/plombier/99.webp`)).toBe(false);
    expect(stock(`${S3}/stock/../sites/x/a.webp`)).toBe(false);
    for (const variant of [
      `${S3}/stock/plombier/01.webp?v=1`,
      `${S3}/stock//plombier/01.webp`,
      `${S3}/stock/%2e%2e/plombier/01.webp`,
      `${S3}/stock/Plombier/01.webp`,
      'https://MEDIA.weboria.fr/stock/plombier/01.webp',
      `${S3}/stock/plombier/01.webp/../../sites/autre/x.webp`,
    ])
      expect(stock(variant)).toBe(false);
    expect(stockMediaMatcher(undefined)(`${S3}/stock/plombier/01.webp`)).toBe(false);

    const content = build(3);
    const photo = { url: `${S3}/stock/plombier/02.webp`, alt: '', width: 1600, height: 1067 };
    const withGallery = {
      ...content,
      sections: content.sections.map((section) =>
        section.type === 'gallery' ? { ...section, items: [{ image: photo }] } : section,
      ),
    };
    const cleaned = withoutForeignMedia(withGallery, () => false, stock);
    expect(placedMedia(cleaned).gallery).toHaveLength(0);
    expect(placedMedia(cleaned).ambiance).toHaveLength(3);
  });
});
