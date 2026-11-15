import {
  type ActivityStep,
  activityStepSchema,
  type AiCopy,
  aiCopySchema,
  buildOnboardingContent,
  isValidSiret,
  onboardingAnswersSchema,
  type LegalAnswers,
  legalAnswersSchema,
  reachedStep,
  slugify,
  slugIssue,
  styleStepSchema,
  tradeStepSchema,
} from './onboarding';
import { TRADE_IDS, tradeSections } from './trades';

const activity: ActivityStep = activityStepSchema.parse({
  businessName: 'Plomberie Martin',
  phone: '02 38 12 34 56',
  zone: 'Orléans et 20 km autour',
  services: ['Dépannage et fuites', 'Chauffe-eau', 'Salle de bain'],
  highlight: 'Artisan depuis 12 ans.',
  emergency: true,
});

const legal: LegalAnswers = legalAnswersSchema.parse({
  siret: '552 081 317 66522',
  legalName: 'Julien Martin',
  legalForm: 'EI',
  director: 'Julien Martin',
  street: '12 rue des Carmes',
  postalCode: '45000',
  city: 'Orléans',
});

describe('slugify et slugIssue', () => {
  it('normalise un nom d’entreprise en sous-domaine', () => {
    expect(slugify('Plomberie Martin & Fils')).toBe('plomberie-martin-fils');
    expect(slugify('  Élec’Pro  Orléans ')).toBe('elec-pro-orleans');
    expect(slugify('x'.repeat(80))).toHaveLength(63);
  });

  it.each([
    ['ab', '3 à 63 caractères'],
    ['-martin', '3 à 63 caractères'],
    ['martin-', '3 à 63 caractères'],
    ['mar--tin', '3 à 63 caractères'],
    ['Martin', '3 à 63 caractères'],
    ['apercu', 'réservée'],
    ['www', 'réservée'],
    ['tmp-0190', 'réservée'],
  ])('refuse %s', (slug, message) => {
    expect(slugIssue(slug)).toContain(message);
  });

  it('accepte un sous-domaine valide', () => {
    expect(slugIssue('plomberie-martin')).toBeNull();
    // Sous-domaines des sites d'exemple des modèles (étape 21).
    expect(slugIssue('modele-cocon')).toBe('Cette adresse est réservée.');
  });
});

describe('isValidSiret', () => {
  it('vérifie la clé de Luhn', () => {
    expect(isValidSiret('55208131766522')).toBe(true);
    expect(isValidSiret('55208131766523')).toBe(false);
    expect(isValidSiret('5520813176652')).toBe(false);
  });

  it('applique la règle propre à La Poste', () => {
    expect(isValidSiret('35600000000001')).toBe(true);
    expect(isValidSiret('35600000000002')).toBe(false);
  });

  it('accepte les espaces à la saisie', () => {
    expect(legal.siret).toBe('55208131766522');
  });
});

describe('réponses de l’onboarding', () => {
  it('exige une description pour « Autre métier »', () => {
    expect(tradeStepSchema.safeParse({ trade: 'autre' }).success).toBe(false);
    expect(tradeStepSchema.safeParse({ trade: 'autre', customTrade: 'Tapissier' }).success).toBe(
      true,
    );
    expect(tradeStepSchema.safeParse({ trade: 'inconnu' }).success).toBe(false);
  });

  it('limite le style aux styles proposés et à la palette', () => {
    const style = { style: 'MODERN', primaryColor: '#0b3b33', font: 'ELEGANT' };
    expect(styleStepSchema.safeParse(style).success).toBe(true);
    expect(styleStepSchema.safeParse({ ...style, style: 'WARM' }).success).toBe(true);
    expect(styleStepSchema.safeParse({ ...style, style: 'NEON' }).success).toBe(false);
    expect(styleStepSchema.safeParse({ ...style, primaryColor: '#FDE68A' }).success).toBe(false);
  });
});

describe('buildOnboardingContent', () => {
  it.each(TRADE_IDS)('donne un contenu valide sans IA pour le métier %s', (trade) => {
    const content = buildOnboardingContent(
      {
        trade: { trade, customTrade: trade === 'autre' ? 'Tapissier' : undefined },
        activity,
        legal,
      },
      null,
    );
    // Atouts, déroulé et FAQ n'existent que rédigés (IA ou éditeur) : jamais de texte générique.
    const unwritten = ['benefits', 'process', 'faq'];
    expect(content.sections.map((section) => section.type)).toEqual(
      tradeSections(trade).filter((type) => !unwritten.includes(type)),
    );
    expect(content.sections.find((section) => section.type === 'about')).toMatchObject({
      text: activity.highlight,
    });
  });

  it('reprend la copie de l’IA sans toucher aux coordonnées ni aux titres des services', () => {
    const copy: AiCopy = aiCopySchema.parse({
      seo: { title: 'Plombier à Orléans', description: 'Dépannage 7j/7 à Orléans.' },
      hero: {
        badge: 'Orléans et alentours',
        title: 'Votre plombier à Orléans, même le week-end',
        subtitle: 'Prix annoncé avant chaque intervention.',
      },
      services: [
        { title: 'Fuites (renommé)', description: 'Recherche et réparation de fuites.' },
        { title: 'Chauffe-eau', description: 'Installation et entretien.' },
        { title: 'Salle de bain', description: 'Rénovation complète.' },
      ],
      emergency: { title: 'Urgences', text: 'Nous intervenons le week-end.' },
      area: { title: 'Où nous intervenons', text: 'Orléans et 20 km autour.' },
      contact: { title: 'Demander un devis', text: 'Réponse sous 24 h.' },
    });
    const content = buildOnboardingContent({ trade: { trade: 'plombier' }, activity, legal }, copy);

    expect(content.business).toMatchObject({
      name: 'Plomberie Martin',
      phone: '02 38 12 34 56',
      legal: { siret: '55208131766522', legalForm: 'EI' },
    });
    const hero = content.sections.find((section) => section.type === 'hero');
    expect(hero).toMatchObject({ title: 'Votre plombier à Orléans, même le week-end' });
    const services = content.sections.find((section) => section.type === 'services');
    expect(services?.type === 'services' && services.items[0]).toEqual({
      title: 'Dépannage et fuites',
      description: 'Recherche et réparation de fuites.',
    });
  });

  it('désactive les urgences quand l’artisan n’en propose pas', () => {
    const content = buildOnboardingContent(
      { trade: { trade: 'plombier' }, activity: { ...activity, emergency: false }, legal },
      null,
    );
    expect(content.sections.find((section) => section.type === 'emergency')?.enabled).toBe(false);
    expect(content.business.hoursNote).toBeUndefined();
  });
});

describe('reachedStep', () => {
  it('reprend à la première étape sans réponse', () => {
    expect(reachedStep({})).toBe(1);
    expect(reachedStep({ trade: { trade: 'plombier' }, activity })).toBe(2);
    expect(reachedStep({ trade: { trade: 'plombier' }, activity, legal })).toBe(3);
  });
});

describe('modèle de la landing dans les réponses', () => {
  it('ignore un modèle retiré du catalogue sans perdre les autres réponses', () => {
    const answers = onboardingAnswersSchema.parse({
      trade: { trade: 'plombier' },
      model: { model: 'modele-retire' },
    });
    expect(answers.model).toBeUndefined();
    expect(answers.trade).toEqual({ trade: 'plombier' });
  });
});
