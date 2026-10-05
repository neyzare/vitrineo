import { contentIssues, deepEqual, draftChanges, type SiteDraft, withStructureOf } from './editor';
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

describe('withStructureOf', () => {
  it('garde la disposition de la référence, et rien d’autre ne change', () => {
    const reference = content();
    for (const section of reference.sections) {
      if (section.type === 'hero') section.variant = 'centered';
    }
    const edited = structuredClone(reference);
    for (const section of edited.sections) {
      if (section.type === 'hero') {
        section.variant = 'photo';
        section.title = 'Autre titre';
      }
    }
    const result = withStructureOf(reference, edited);
    const hero = result.sections.find((section) => section.type === 'hero');
    expect(hero?.variant).toBe('centered');
    expect(hero?.type === 'hero' && hero.title).toBe('Autre titre');
  });

  it('impose la disposition d’origine sans référence ou pour une section ajoutée', () => {
    const edited = content();
    for (const section of edited.sections) {
      if (section.type === 'gallery') section.variant = 'featured';
    }
    const withoutGallery = {
      ...edited,
      sections: edited.sections.filter((s) => s.type !== 'gallery'),
    };
    for (const reference of [null, withoutGallery]) {
      const gallery = withStructureOf(reference, edited).sections.find((s) => s.type === 'gallery');
      expect(gallery?.variant).toBe('grid');
    }
  });
});
