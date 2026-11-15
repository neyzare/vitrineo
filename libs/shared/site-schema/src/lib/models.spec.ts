import {
  aiCopySchema,
  buildOnboardingContent,
  defaultCopy,
  activityStepSchema,
  legalAnswersSchema,
  siteComposition,
} from './onboarding';
import { modelSampleContent } from './model-sample';
import { defaultComposition } from './composition';
import { modelComposition, modelPlan, SITE_MODELS, siteModel } from './models';
import { siteContentSchema } from './site-content.schema';

describe('modèles de sites', () => {
  it.each(SITE_MODELS.map((model) => model.id))('donne un site d’exemple valide : %s', (id) => {
    const model = siteModel(id);
    if (!model) throw new Error(id);
    const content = modelSampleContent(model);
    expect(siteContentSchema.safeParse(content).success).toBe(true);
    const hero = content.sections.find((section) => section.type === 'hero');
    expect(hero?.variant).toBe(model.composition.hero);
    // Le site d'exemple montre les sections rédigées (étape 26), comme un site rédigé par l'IA.
    const types = content.sections.map((section) => section.type);
    expect(types).toEqual(expect.arrayContaining(['about', 'benefits', 'faq']));
  });

  it('adapte la composition au métier (un coiffeur n’a ni urgences ni zone)', () => {
    const socle = siteModel('socle');
    if (!socle) throw new Error('socle');
    const types = modelComposition(socle, 'coiffeur', false).sections.map((s) => s.type);
    expect(types).not.toContain('area');
    expect(types).not.toContain('emergency');
    expect(types).toContain('contact');
  });

  it('impose sa composition à la place de celle de l’IA', () => {
    const activity = activityStepSchema.parse({
      businessName: 'Salon Test',
      phone: '02 38 00 00 00',
      zone: 'Orléans',
      services: ['Coupe', 'Couleur'],
      emergency: false,
    });
    const legal = legalAnswersSchema.parse({
      siret: '732 829 320 00074',
      legalName: 'Test',
      legalForm: 'EI',
      director: 'Test',
      street: '1 rue',
      postalCode: '45000',
      city: 'Orléans',
    });
    const copy = aiCopySchema.parse({
      ...defaultCopy({ trade: 'coiffeur' }, activity, 'Orléans'),
      composition: {
        style: 'MODERN',
        hero: 'split',
        sections: [{ type: 'services', variant: 'cards' }],
        pages: [],
      },
    });
    const content = buildOnboardingContent(
      { trade: { trade: 'coiffeur' }, activity, legal, model: { model: 'eclat' } },
      copy,
    );
    const variants = content.sections.map((s) => `${s.type}:${s.variant}`);
    expect(variants).toContain('services:list');
    expect(variants).toContain('gallery:featured');
  });

  it('range les modèles par formule : trois de chaque', () => {
    const count = (plan: string) => SITE_MODELS.filter((m) => modelPlan(m) === plan).length;
    expect([count('essentiel'), count('pro'), count('premium')]).toEqual([3, 3, 3]);
    // Un modèle par style : chaque modèle a son identité.
    expect(new Set(SITE_MODELS.map((m) => m.composition.style)).size).toBe(SITE_MODELS.length);
  });

  it('ne garde pas un style Pro ou Premium conseillé par l’IA', () => {
    const proposed = { ...defaultComposition('coiffeur', false), style: 'PRESTIGE' as const };
    expect(siteComposition('coiffeur', false, proposed).style).toBe('ECLAT');
    expect(siteComposition('coiffeur', false, { ...proposed, style: 'CLAIR' }).style).toBe('CLAIR');
  });
});
