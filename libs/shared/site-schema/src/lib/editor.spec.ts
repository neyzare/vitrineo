import {
  addableSections,
  addSection,
  contentIssues,
  deepEqual,
  draftChanges,
  placeSection,
  removeSection,
  type SiteDraft,
  structureChanged,
  structureIssues,
} from './editor';
import { type SiteContent, siteContentSchema } from './site-content.schema';
import { plumberModernContent } from './templates';

function content(): SiteContent {
  return siteContentSchema.parse(
    plumberModernContent({
      business: {
        name: 'Plomberie Test',
        phone: '02 38 12 34 56',
        address: { street: '1 rue', postalCode: '45000', city: 'Orléans' },
        hours: [{ days: ['MONDAY'], opens: '08:00', closes: '18:00' }],
        legal: { legalName: 'Test', legalForm: 'EI', siret: '12345678900012', director: 'Test' },
      },
      cities: ['Orléans'],
    }),
  );
}

const draft = (value: SiteContent, primaryColor = '#0b3b33', style = 'MODERN'): SiteDraft => ({
  content: value,
  primaryColor,
  style,
});

describe('draftChanges', () => {
  it('ne trouve rien quand le brouillon est identique (ordre des clés compris)', () => {
    const published = content();
    expect(draftChanges(draft(published), draft(reverseKeys(published)))).toEqual([]);
  });

  it('liste les sections modifiées, l’ordre, les coordonnées et l’apparence', () => {
    const published = content();
    const edited = structuredClone(published);
    const [hero, services, ...rest] = edited.sections;
    if (!hero || services?.type !== 'services') throw new Error('Contenu de test inattendu');
    edited.sections = [services, hero, ...rest];
    services.title = 'Nos prestations';
    const emergency = edited.sections.find((section) => section.type === 'emergency');
    if (emergency) emergency.enabled = !emergency.enabled;
    edited.business.phone = '06 00 00 00 00';
    edited.business.hoursNote = 'Urgences 7j/7';

    expect(draftChanges(draft(published), draft(edited, '#1D4ED8', 'CLASSIC'))).toEqual([
      'Ordre des sections',
      'Nos services',
      'Urgences 7j/7',
      'Téléphone',
      'Horaires',
      'Couleur principale',
      'Style',
    ]);
  });

  it('ignore la casse de la couleur', () => {
    const published = content();
    expect(draftChanges(draft(published, '#0B3B33'), draft(published, '#0b3b33'))).toEqual([]);
  });

  it('annonce une première publication quand rien n’est en ligne', () => {
    expect(draftChanges(null, draft(content()))).toEqual(['Première publication']);
  });
});

/** Même valeur, clés des objets dans l'ordre inverse (comme après un passage par jsonb). */
function reverseKeys<T>(value: T): T {
  if (Array.isArray(value)) return value.map(reverseKeys) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .reverse()
        .map(([key, entry]) => [key, reverseKeys(entry)]),
    ) as T;
  }
  return value;
}

describe('contentIssues', () => {
  it('donne un message par champ, en français', () => {
    const invalid = structuredClone(content()) as unknown as {
      sections: { title?: string }[];
      business: { name: string };
    };
    invalid.business.name = '';
    const services = invalid.sections[1];
    if (!services) throw new Error('Contenu de test inattendu');
    services.title = 'x'.repeat(61);
    expect(contentIssues(invalid)).toEqual({
      'business.name': 'Ce champ est obligatoire.',
      'sections.1.title': '60 caractères au maximum.',
    });
  });

  it('est vide pour un contenu valide', () => {
    expect(contentIssues(content())).toEqual({});
  });
});

describe('deepEqual', () => {
  it('traite une clé à undefined comme absente', () => {
    expect(deepEqual({ a: 1, b: undefined }, { a: 1 })).toBe(true);
    expect(deepEqual([1, { a: 2 }], [1, { a: 3 }])).toBe(false);
    expect(deepEqual([], {})).toBe(false);
  });
});

describe('structure (éditeur avancé)', () => {
  it('textes, photos et masquage ne changent pas la structure', () => {
    const before = content();
    const after = structuredClone(before);
    for (const section of after.sections) {
      if (section.type === 'hero') section.title = 'Autre titre';
      if (section.type === 'gallery') section.enabled = false;
    }
    expect(structureChanged(before, after)).toBe(false);
  });

  it('ordre, suppression, ajout et disposition changent la structure', () => {
    const before = content();
    const reordered = { ...before, sections: [...before.sections].reverse() };
    expect(structureChanged(before, reordered)).toBe(true);
    const gallery = before.sections.find((s) => s.type === 'gallery');
    if (!gallery) throw new Error('pas de galerie');
    const removed = removeSection(before, gallery.id);
    expect(structureChanged(before, removed)).toBe(true);
    expect(structureChanged(removed, addSection(removed, 'gallery'))).toBe(true);
    const variant = structuredClone(before);
    for (const section of variant.sections) {
      if (section.type === 'hero') section.variant = 'photo';
    }
    expect(structureChanged(before, variant)).toBe(true);
  });

  it('ajoute une section valide avant les mentions légales, une seule par type', () => {
    const base = content();
    const contact = base.sections.find((s) => s.type === 'contact');
    if (!contact) throw new Error('pas de contact');
    const without = removeSection(base, contact.id);
    expect(addableSections(without)).toContain('contact');
    const added = addSection(without, 'contact');
    expect(siteContentSchema.safeParse(added).success).toBe(true);
    expect(added.sections.at(-1)?.type).toBe('legal');
    expect(added.sections.at(-2)?.type).toBe('contact');
    expect(addableSections(added)).not.toContain('contact');
  });

  it('ajoute chaque type de section, valide', () => {
    const base = content();
    for (const type of [
      'services',
      'emergency',
      'gallery',
      'reviews',
      'area',
      'contact',
    ] as const) {
      const existing = base.sections.find((s) => s.type === type);
      const without = existing ? removeSection(base, existing.id) : base;
      expect(siteContentSchema.safeParse(addSection(without, type)).success).toBe(true);
    }
  });

  it('garde-fous : en-tête en haut, mentions légales en bas', () => {
    const base = content();
    const [hero, second, ...rest] = base.sections;
    const swapped = { ...base, sections: [second, hero, ...rest] as SiteContent['sections'] };
    expect(structureIssues(swapped, { leads: false })).toHaveLength(1);
    const legal = base.sections.at(-1);
    const legalUp = {
      ...base,
      sections: [legal, ...base.sections.slice(0, -1)] as SiteContent['sections'],
    };
    expect(structureIssues(legalUp, { leads: false })).toHaveLength(2);
  });

  it('les titres des pages ne font pas partie de la structure', () => {
    const base = content();
    const services = base.sections.find((s) => s.type === 'services');
    if (!services) throw new Error('pas de services');
    const page = {
      slug: 'services',
      title: 'Services',
      description: 'Nos services.',
      sections: [services.id],
    };
    const paged = { ...base, pages: [page] };
    expect(structureChanged(paged, { ...paged, pages: [{ ...page, title: 'Autre titre' }] })).toBe(
      false,
    );
    expect(structureChanged(paged, { ...paged, pages: [{ ...page, slug: 'autre' }] })).toBe(true);
  });

  it('garde-fous : en-tête toujours là, contact obligatoire avec les prospects', () => {
    const base = content();
    const contact = base.sections.find((s) => s.type === 'contact');
    const hero = base.sections.find((s) => s.type === 'hero');
    if (!contact || !hero) throw new Error('sections manquantes');
    expect(structureIssues(base, { leads: true })).toEqual([]);
    expect(structureIssues(removeSection(base, contact.id), { leads: true })).toHaveLength(1);
    expect(structureIssues(removeSection(base, contact.id), { leads: false })).toEqual([]);
    expect(structureIssues(removeSection(base, hero.id), { leads: false })).toHaveLength(1);
  });
});

describe('draftChanges : pages', () => {
  it('signale une modification des pages seules', () => {
    const published = content();
    const services = published.sections.find((s) => s.type === 'services');
    if (!services) throw new Error('pas de services');
    const paged = {
      ...published,
      pages: [
        {
          slug: 'services',
          title: 'Services',
          description: 'Nos services.',
          sections: [services.id],
        },
      ],
    };
    expect(draftChanges(draft(published), draft(paged))).toEqual(['Pages']);
  });
});

describe('placeSection', () => {
  it('déplace une section de page en page, une page vide disparaît', () => {
    const base = content();
    const [first, second] = base.sections.filter((s) => s.type !== 'hero' && s.type !== 'legal');
    if (!first || !second) throw new Error('sections manquantes');
    const paged = {
      ...base,
      pages: [
        { slug: 'a', title: 'A', description: 'Page A.', sections: [first.id] },
        { slug: 'b', title: 'B', description: 'Page B.', sections: [second.id] },
      ],
    };
    const moved = placeSection(paged, first.id, 'b');
    expect(moved.pages).toEqual([{ ...paged.pages[1], sections: [second.id, first.id] }]);
    expect(placeSection(moved, first.id, null).pages[0]?.sections).toEqual([second.id]);
    expect(siteContentSchema.safeParse(moved).success).toBe(true);
  });
});
