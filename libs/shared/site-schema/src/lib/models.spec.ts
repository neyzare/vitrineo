import {
  aiCopySchema,
  buildOnboardingContent,
  defaultCopy,
  activityStepSchema,
  legalAnswersSchema,
} from './onboarding';
import { modelSampleContent } from './model-sample';
import { modelComposition, SITE_MODELS, siteModel } from './models';
import { siteContentSchema } from './site-content.schema';

describe('modèles de sites', () => {
  it.each(SITE_MODELS.map((model) => model.id))('donne un site d’exemple valide : %s', (id) => {
    const model = siteModel(id);
    if (!model) throw new Error(id);
    const content = modelSampleContent(model);
    expect(siteContentSchema.safeParse(content).success).toBe(true);
    const hero = content.sections.find((section) => section.type === 'hero');
    expect(hero?.variant).toBe(model.composition.hero);
  });

  it('adapte la composition au métier (un coiffeur n’a ni urgences ni zone)', () => {
    const atelier = siteModel('atelier');
    if (!atelier) throw new Error('atelier');
    const types = modelComposition(atelier, 'coiffeur', false).sections.map((s) => s.type);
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
      { trade: { trade: 'coiffeur' }, activity, legal, model: { model: 'cocon' } },
      copy,
    );
    const variants = content.sections.map((s) => `${s.type}:${s.variant}`);
    expect(variants).toContain('hero:centered');
    expect(variants).toContain('services:list');
  });
});
