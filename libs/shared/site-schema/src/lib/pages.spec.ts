import { withStructureOf } from './editor';
import { pagesFor, pageOfSection, sectionRoute, sectionsOfPage, visiblePages } from './pages';
import { type SiteContent, siteContentSchema, type SiteContentInput } from './site-content.schema';
import { plumberModernContent } from './templates';

function input(): SiteContentInput {
  return plumberModernContent({
    business: {
      name: 'Plomberie Test',
      phone: '02 38 12 34 56',
      address: { street: '1 rue', postalCode: '45000', city: 'Orléans' },
      hours: [{ days: ['MONDAY'], opens: '08:00', closes: '18:00' }],
      legal: { legalName: 'Test', legalForm: 'EI', siret: '81234567800019', director: 'Test' },
    },
    cities: ['Orléans'],
  });
}

const PAGES = [
  {
    slug: 'services',
    title: 'Nos services',
    description: 'Tous nos services.',
    sections: ['services'],
  },
  {
    slug: 'contact',
    title: 'Contact',
    description: 'Nous contacter.',
    sections: ['zone', 'contact'],
  },
];

function multiPage(): SiteContent {
  return siteContentSchema.parse({ ...input(), pages: PAGES });
}

describe('pages : schéma', () => {
  it('donne une liste vide à un contenu d’avant les pages', () => {
    expect(siteContentSchema.parse(input()).pages).toEqual([]);
  });

  it('refuse une adresse réservée, l’en-tête dans une page, une section inconnue ou placée deux fois', () => {
    const parse = (pages: unknown) => siteContentSchema.safeParse({ ...input(), pages }).success;
    expect(parse(PAGES)).toBe(true);
    expect(parse([{ ...PAGES[0], slug: 'mentions-legales' }])).toBe(false);
    expect(parse([{ ...PAGES[0], slug: 'Services' }])).toBe(false);
    expect(parse([{ ...PAGES[0], sections: ['accueil'] }])).toBe(false);
    expect(parse([{ ...PAGES[0], sections: ['inconnue'] }])).toBe(false);
    expect(parse([PAGES[0], { ...PAGES[1], sections: ['services'] }])).toBe(false);
    expect(parse([PAGES[0], { ...PAGES[1], slug: 'services' }])).toBe(false);
  });
});

describe('pages : placement', () => {
  it('sans le droit multipage, tout reste sur l’accueil', () => {
    const content = multiPage();
    expect(visiblePages(content, false)).toEqual([]);
    expect(sectionRoute(content, 'contact', false)).toBe('');
    expect(sectionsOfPage(content, null, false).map((s) => s.id)).toContain('contact');
  });

  it('avec le droit, chaque section est sur sa page, dans l’ordre du contenu', () => {
    const content = multiPage();
    expect(sectionRoute(content, 'contact', true)).toBe('contact');
    expect(pageOfSection(content, 'accueil', true)).toBeNull();
    const contactPage = visiblePages(content, true).find((p) => p.slug === 'contact') ?? null;
    expect(sectionsOfPage(content, contactPage, true).map((s) => s.id)).toEqual([
      'zone',
      'contact',
    ]);
    expect(sectionsOfPage(content, null, true).map((s) => s.id)).not.toContain('services');
  });

  it('masque une page dont toutes les sections sont désactivées', () => {
    const content = multiPage();
    for (const section of content.sections) {
      if (section.id === 'services') section.enabled = false;
    }
    expect(visiblePages(content, true).map((p) => p.slug)).toEqual(['contact']);
  });

  it('masque une page dont les sections n’ont rien à afficher (galerie vide)', () => {
    const content = siteContentSchema.parse({
      ...input(),
      pages: [
        {
          slug: 'realisations',
          title: 'Réalisations',
          description: 'Nos chantiers.',
          sections: ['realisations'],
        },
      ],
    });
    expect(visiblePages(content, true)).toEqual([]);
  });
});

describe('pages : recopie de la structure', () => {
  it('reprend les pages de la référence et retire les sections absentes, sans erreur', () => {
    const reference = multiPage();
    const draft = siteContentSchema.parse({
      ...input(),
      sections: input().sections.filter((s) => s.id !== 'services'),
      pages: [],
    });
    expect(pagesFor(reference, draft).map((p) => p.slug)).toEqual(['contact']);
    const result = withStructureOf(reference, draft);
    expect(siteContentSchema.safeParse(result).success).toBe(true);
  });

  it('ignore les pages envoyées par le navigateur', () => {
    const tampered = multiPage();
    expect(withStructureOf(null, tampered).pages).toEqual([]);
  });
});
