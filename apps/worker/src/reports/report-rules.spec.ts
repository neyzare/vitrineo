import type { AdviceAction } from '@weboria/shared-types';
import type { ReportData } from './report-data';
import { monthRange, previousMonth } from './report-data';
import { monthlyReportMail } from './report-emails';
import { duplicatesPending, ruleAdvices, ruleReport, uncoveredQuery } from './report-rules';
import { checkReport, containsContact } from './report-schema';

function data(overrides: Partial<ReportData> = {}): ReportData {
  return {
    monthLabel: 'septembre 2026',
    previousMonthLabel: 'août 2026',
    trade: 'Plombier',
    city: 'Orléans',
    sections: ['hero', 'services', 'contact', 'legal'],
    services: ['Dépannage', 'Chauffe-eau'],
    metrics: {
      leads: 14,
      leadsPrevious: 11,
      callClicks: 23,
      callClicksPrevious: 20,
      visits: 1284,
      visitsPrevious: 1190,
      averagePosition: 7.4,
      averagePositionPrevious: 8.6,
      wonLeads: 3,
      averageResponseMinutes: 120,
    },
    sources: { 'Recherche Google': 600 },
    mobileShare: 71,
    topPages: [{ path: '/chauffe-eau', views: 176 }],
    topQueries: [{ query: 'dépannage urgent plombier', clicks: 31, impressions: 400, position: 6 }],
    newQueries: [{ query: 'détartrage chaudière', impressions: 40 }],
    leads: { total: 14, byStatus: { NEW: 2, WON: 3 }, urgent: 2, wonAmountEuros: 4200 },
    responseByWeekday: {
      lundi: 90,
      mardi: 100,
      mercredi: 80,
      jeudi: 110,
      vendredi: 540,
      samedi: null,
      dimanche: null,
    },
    reviews: { total: 4, averageRating: 4.8, unanswered: 2 },
    ...overrides,
  };
}

const context = (overrides: Partial<Parameters<typeof ruleAdvices>[0]> = {}) => ({
  data: data(),
  monthKey: '2026-09',
  existingKeys: new Set<string>(),
  latestUnansweredReviewId: 'r1',
  siteText: 'Plomberie Martin dépannage chauffe-eau Orléans',
  pendingActions: [],
  ...overrides,
});

describe('conseils par règles', () => {
  it('propose d’abord l’urgence, les avis et le jour de rappel le plus lent', () => {
    const keys = ruleAdvices(context()).map((advice) => advice.key);
    expect(keys.slice(0, 5)).toEqual([
      'add-emergency-section',
      'reply-reviews-r1',
      'faster-callback-vendredi-2026-09',
      'add-gallery-section',
      'search-detartrage-chaudiere',
    ]);
  });

  it('ne repropose jamais une clé, ni une action déjà en attente', () => {
    const keys = ruleAdvices(
      context({
        existingKeys: new Set(['add-emergency-section']),
        pendingActions: [{ type: 'REPLY_REVIEWS' }, { type: 'ADD_SECTION', section: 'gallery' }],
      }),
    ).map((advice) => advice.key);
    expect(keys).not.toContain('add-emergency-section');
    expect(keys).not.toContain('reply-reviews-r1');
    expect(keys).not.toContain('add-gallery-section');
    expect(keys.length).toBeGreaterThanOrEqual(3);
  });

  it('compare les actions en attente : même type, même section', () => {
    const pending: AdviceAction[] = [{ type: 'ADD_SECTION', section: 'gallery' }];
    expect(duplicatesPending({ type: 'ADD_SECTION', section: 'gallery' }, pending)).toBe(true);
    expect(duplicatesPending({ type: 'ADD_SECTION', section: 'area' }, pending)).toBe(false);
    expect(duplicatesPending({ type: 'OPEN_SCREEN', screen: 'prospects' }, pending)).toBe(false);
  });

  it('repère une recherche dont le site ne parle pas', () => {
    expect(uncoveredQuery('détartrage chaudière', 'Plombier chauffe-eau')).toBe(true);
    expect(uncoveredQuery('chauffe-eau Orléans', 'Plombier chauffe-eau à Orléans')).toBe(false);
  });

  it('rédige un rapport complet sans IA, à partir des seuls chiffres', () => {
    const report = ruleReport(context());
    expect(report.headline).toBe('Plus de demandes qu’en août');
    expect(report.summary).toBe(
      '14 demandes, 23 appels depuis le site et 1\u202f284 visites en septembre 2026. Position moyenne sur Google : 7,4.',
    );
    expect(report.highlights.length).toBeGreaterThan(0);
    expect(report.advices).toHaveLength(3);
  });
});

describe('validation du rapport rédigé par l’IA', () => {
  const valid = {
    headline: 'Votre meilleur mois depuis l’ouverture',
    summary: '14 demandes et 23 appels depuis le site ce mois-ci.',
    highlights: ['La page Chauffe-eau attire des visites.'],
    advices: [
      {
        key: 'add-emergency-section',
        title: 'Ajoutez une section Urgences',
        body: '31 visiteurs ont cherché un dépannage urgent sans le trouver.',
        expectedEffect: 'Plus d’appels depuis mobile',
        impact: 'HIGH',
        action: { type: 'ADD_SECTION', section: 'emergency' },
      },
      {
        key: 'reply-reviews',
        title: 'Répondez à vos avis',
        body: 'Deux avis récents n’ont pas encore de réponse publiée.',
        expectedEffect: 'Meilleure image',
        impact: 'MEDIUM',
        action: { type: 'REPLY_REVIEWS' },
      },
      {
        key: 'see-prospects',
        title: 'Rappelez vos demandes',
        body: 'Deux demandes attendent encore votre premier rappel.',
        expectedEffect: 'Moins de prospects perdus',
        impact: 'LOW',
        action: null,
      },
    ],
  };
  const checkContext = {
    sections: ['hero'],
    unansweredReviews: 2,
    existingKeys: new Set<string>(),
    pendingActions: [],
  };

  it('accepte un rapport conforme', () => {
    expect(checkReport(JSON.stringify(valid), checkContext)).toMatchObject({ ok: true });
  });

  it('refuse coordonnées, sections existantes, clés déjà proposées et avis inexistants', () => {
    const report = structuredClone(valid);
    report.summary = 'Appelez le 06 12 34 56 78 pour en savoir plus.';
    const result = checkReport(JSON.stringify(report), {
      sections: ['emergency'],
      unansweredReviews: 0,
      existingKeys: new Set(['see-prospects']),
      pendingActions: [],
    });
    expect(result.ok).toBe(false);
    const errors = result.ok ? '' : result.errors;
    expect(errors).toContain('Aucune adresse e-mail');
    expect(errors).toContain('existe déjà');
    expect(errors).toContain('déjà été proposé');
    expect(errors).toContain('Tous les avis ont une réponse');
  });

  it('refuse un JSON invalide ou un mauvais nombre de conseils', () => {
    expect(checkReport('pas du json', checkContext).ok).toBe(false);
    expect(
      checkReport(JSON.stringify({ ...valid, advices: valid.advices.slice(0, 2) }), checkContext)
        .ok,
    ).toBe(false);
  });

  it('détecte les coordonnées', () => {
    expect(containsContact('écrivez à julien@exemple.fr')).toBe(true);
    expect(containsContact('voir www.exemple.fr')).toBe(true);
    expect(containsContact('14 demandes en septembre')).toBe(false);
  });
});

describe('dates du rapport', () => {
  it('donne le mois précédent en heure de Paris', () => {
    // 1er octobre 0 h 30 à Paris = 30 septembre 22 h 30 UTC.
    expect(previousMonth(new Date('2026-09-30T22:30:00Z'))).toBe('2026-09-01');
    expect(previousMonth(new Date('2026-01-15T10:00:00Z'))).toBe('2025-12-01');
    expect(monthRange('2026-09-01')).toEqual({
      from: '2026-09-01',
      to: '2026-09-30',
      previousFrom: '2026-08-01',
    });
  });
});

describe('e-mail du rapport', () => {
  it('reprend chiffres, évolutions et actions, textes échappés', () => {
    const mail = monthlyReportMail({
      to: 'julien@example.test',
      appUrl: 'http://localhost:4200',
      firstName: 'Julien',
      monthLabel: 'septembre 2026',
      previousMonthName: 'août',
      nextMonthName: 'octobre',
      report: {
        headline: 'Votre meilleur mois <b>depuis</b> l’ouverture du site',
        highlights: ['La page Chauffe-eau a attiré 176 visites.'],
        metrics: data().metrics,
        advices: [
          { title: 'Ajoutez une section Urgences', body: 'Raison courte. Détail.' },
          { title: 'Répondez à vos avis', body: 'Deux avis sans réponse.' },
          { title: 'Rappelez plus vite', body: 'Neuf heures le vendredi.' },
        ],
      },
    });
    expect(mail.subject).toBe(
      'Rapport de septembre 2026 : Votre meilleur mois <b>depuis</b> l’ouverture du site',
    );
    expect(mail.html).toContain(
      'Votre meilleur mois &lt;b&gt;depuis&lt;/b&gt; l’ouverture du site, Julien.',
    );
    expect(mail.html).toContain('&lt;b&gt;depuis&lt;/b&gt;');
    expect(mail.html).toContain('+3 par rapport à août');
    expect(mail.html).toContain('gagne 1,2 place');
    expect(mail.html).toContain('Trois actions pour octobre');
    expect(mail.html).toContain('Raison courte.');
    expect(mail.html).not.toContain('Détail.');
    expect(mail.html).toContain('http://localhost:4200/conseils');
    expect(mail.text).toContain('Demandes reçues : 14 (+3 par rapport à août)');
    // Séparateur de milliers français : espace fine insécable.
    expect(mail.text).toMatch(/Visites : 1\u202f284 \(\+8 %\)/);
    expect(mail.text).toContain('Gérer mes notifications');
  });
});
