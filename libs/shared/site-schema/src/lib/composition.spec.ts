import {
  type Composition,
  compositionIssues,
  composableSections,
  defaultComposition,
} from './composition';
import {
  type ActivityStep,
  activityStepSchema,
  type AiCopy,
  aiCopySchema,
  buildOnboardingContent,
  defaultCopy,
  type LegalAnswers,
  legalAnswersSchema,
} from './onboarding';
import type { TradeId } from './trades';

const activity: ActivityStep = activityStepSchema.parse({
  businessName: 'Entreprise Test',
  phone: '02 38 12 34 56',
  zone: 'Orléans et 20 km autour',
  services: ['Service un', 'Service deux', 'Service trois'],
  emergency: true,
});
const legal: LegalAnswers = legalAnswersSchema.parse({
  siret: '552 081 317 66522',
  legalName: 'Test',
  legalForm: 'EI',
  director: 'Test',
  street: '1 rue',
  postalCode: '45000',
  city: 'Orléans',
});

function build(trade: TradeId, composition?: Composition) {
  const base = defaultCopy({ trade }, activity, 'Orléans');
  const copy: AiCopy | null = composition ? aiCopySchema.parse({ ...base, composition }) : null;
  return buildOnboardingContent({ trade: { trade }, activity, legal }, copy);
}

const layout = (trade: TradeId, composition?: Composition) =>
  build(trade, composition).sections.map((s) => `${s.type}:${s.variant}`);

describe('composition du site', () => {
  it('sans IA, deux métiers de catégories différentes ont des sites différents', () => {
    expect(defaultComposition('plombier').style).toBe('MODERN');
    expect(defaultComposition('coiffeur').style).toBe('WARM');
    expect(defaultComposition('kinesitherapeute').style).toBe('CLASSIC');
    expect(layout('plombier')).not.toEqual(layout('coiffeur'));
  });

  it('applique l’ordre, les dispositions et les pages proposés par l’IA', () => {
    const composition: Composition = {
      style: 'CLASSIC',
      hero: 'centered',
      sections: [
        { type: 'contact', variant: 'centered' },
        { type: 'services', variant: 'list' },
        { type: 'area', variant: 'split' },
      ],
      pages: [
        {
          slug: 'nos-services',
          title: 'Nos services',
          description: 'Tout ce que nous faisons.',
          sections: ['services'],
        },
      ],
    };
    const content = build('plombier', composition);
    // L'en-tête en tête, les sections oubliées (ordre du métier, disposition par défaut)
    // juste avant le contact, les sections choisies dans l'ordre, les mentions légales à la fin.
    expect(layout('plombier', composition)).toEqual([
      'hero:centered',
      'emergency:banner',
      'gallery:grid',
      'reviews:cards',
      'contact:centered',
      'services:list',
      'area:split',
      'legal:default',
    ]);
    expect(content.pages).toEqual([
      {
        slug: 'nos-services',
        title: 'Nos services',
        description: 'Tout ce que nous faisons.',
        sections: ['services'],
      },
    ]);
  });

  it('retombe sur la composition par défaut quand celle de l’IA est incohérente', () => {
    const allowed = composableSections('coiffeur', true);
    const invalid: Composition = {
      style: 'MODERN',
      hero: 'photo',
      // Zone d'intervention : le coiffeur reçoit dans son salon, pas de section « area ».
      sections: [{ type: 'area', variant: 'split' }],
      pages: [
        { slug: 'contact', title: 'Contact', description: 'Nous joindre.', sections: ['contact'] },
      ],
    };
    expect(compositionIssues(invalid, allowed).length).toBeGreaterThan(0);
    expect(layout('coiffeur', invalid)).toEqual(layout('coiffeur'));
    expect(build('coiffeur', invalid).pages).toEqual([]);
  });

  it('garde au moins une section sur l’accueil', () => {
    const allOnPages: Composition = {
      style: 'MODERN',
      hero: 'split',
      sections: [{ type: 'contact', variant: 'split' }],
      pages: [
        { slug: 'contact', title: 'Contact', description: 'Nous joindre.', sections: ['contact'] },
      ],
    };
    expect(compositionIssues(allOnPages, ['contact']).join()).toMatch(/au moins une section/);
  });

  it('ignore une composition stockée devenue invalide, sans perdre les textes', () => {
    const base = defaultCopy({ trade: 'plombier' }, activity, 'Orléans');
    const stored = aiCopySchema.parse({ ...base, composition: { style: 'NEON' } });
    expect(stored.composition).toBeUndefined();
    expect(stored.hero.title).toBe(base.hero.title);
  });

  it('lit une génération antérieure, sans composition', () => {
    expect(
      aiCopySchema.parse(defaultCopy({ trade: 'plombier' }, activity, 'Orléans')).composition,
    ).toBeUndefined();
  });
});
