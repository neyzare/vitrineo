import {
  enabledSections,
  findSection,
  parseSiteContent,
  SITE_CONTENT_VERSION,
  siteContentSchema,
} from './site-content.schema';
import { plumberModernContent } from './templates';

const business = {
  name: 'Plomberie Martin',
  phone: '02 38 12 34 56',
  email: 'contact@plomberie-martin.fr',
  address: { street: '12 rue des Carmes', postalCode: '45000', city: 'Orléans' },
  hours: [{ days: ['MONDAY', 'FRIDAY'] as const, opens: '08:00', closes: '19:00' }],
  legal: {
    legalName: 'Julien Martin',
    legalForm: 'EI',
    siret: '123 456 789 00012',
    director: 'Julien Martin',
  },
};

function content() {
  return plumberModernContent({
    business: { ...business, hours: [{ ...business.hours[0], days: ['MONDAY', 'FRIDAY'] }] },
    cities: ['Orléans', 'Olivet'],
  });
}

describe('siteContentSchema', () => {
  it('valide le template plombier « Moderne »', () => {
    const result = siteContentSchema.safeParse(content());
    expect(result.success).toBe(true);
    // SIRET normalisé sans espaces.
    expect(result.data?.business.legal.siret).toBe('12345678900012');
  });

  it('refuse une image qui n’est pas en https (hors stockage local)', () => {
    for (const url of [
      'http://cdn.example.com/a.jpg',
      'http://localhost.example.com/a.jpg',
      'https://cdn.example.com/a.jpg?utm_source=x',
      'https://user:pass@cdn.example.com/a.jpg',
      'javascript:alert(1)',
      'data:image/png;base64,AA',
    ]) {
      const data = content();
      data.sections[0] = {
        ...data.sections[0],
        image: { url, alt: '', width: 10, height: 10 },
      } as never;
      expect(siteContentSchema.safeParse(data).success).toBe(false);
    }
  });

  it('accepte une image du stockage local de développement', () => {
    const data = content();
    data.sections[0] = {
      ...data.sections[0],
      image: {
        url: 'http://localhost:9000/vitrio-media/sites/a/1.webp',
        alt: '',
        width: 10,
        height: 10,
      },
    } as never;
    expect(siteContentSchema.safeParse(data).success).toBe(true);
  });

  it('exige les mentions légales et une seule section par type', () => {
    const withoutLegal = content();
    withoutLegal.sections = withoutLegal.sections.filter((section) => section.type !== 'legal');
    expect(siteContentSchema.safeParse(withoutLegal).success).toBe(false);

    const duplicated = content();
    duplicated.sections.push({ ...duplicated.sections[1], id: 'services-2' } as never);
    expect(siteContentSchema.safeParse(duplicated).success).toBe(false);
  });

  it('refuse des horaires incohérents', () => {
    const data = content();
    data.business.hours = [{ days: ['MONDAY'], opens: '19:00', closes: '08:00' }];
    expect(siteContentSchema.safeParse(data).success).toBe(false);
  });
});

describe('parseSiteContent', () => {
  it('lit la version courante et refuse une version inconnue', () => {
    expect(parseSiteContent(content(), SITE_CONTENT_VERSION).success).toBe(true);
    expect(parseSiteContent(content(), 99)).toEqual({
      success: false,
      error: 'Version de contenu non prise en charge : 99.',
    });
    expect(parseSiteContent({ version: 1 }, 1).success).toBe(false);
  });
});

describe('enabledSections / findSection', () => {
  it('ne garde que les sections activées, dans l’ordre', () => {
    const parsed = siteContentSchema.parse(content());
    const types = enabledSections(parsed).map((section) => section.type);
    expect(types).not.toContain('emergency');
    expect(types[0]).toBe('hero');
    expect(findSection(parsed, 'emergency')).toBeUndefined();
    expect(findSection(parsed, 'services')?.items).toHaveLength(3);
  });
});
