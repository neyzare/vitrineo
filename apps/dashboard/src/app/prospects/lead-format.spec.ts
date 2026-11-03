import type { LeadListItem } from '@weboria/shared-types';
import {
  cardFooter,
  formatAmount,
  formatDuration,
  formatVisitHistory,
  parseAmount,
} from './lead-format';

const NBSP = ' ';

function lead(overrides: Partial<LeadListItem>): LeadListItem {
  return {
    id: 'lead-1',
    name: 'Camille Moreau',
    subject: 'Ballon thermodynamique',
    phone: null,
    city: null,
    isUrgent: false,
    channel: 'QUOTE_FORM',
    trafficSource: null,
    status: 'TO_CALL',
    amountCents: null,
    nextFollowUpAt: null,
    lostReason: null,
    receivedAt: '2026-09-20T10:00:00Z',
    statusChangedAt: '2026-09-20T10:00:00Z',
    quoteViews: 0,
    ...overrides,
  };
}

describe('formatAmount / parseAmount', () => {
  it('formate les montants à la française', () => {
    expect(formatAmount(945_000)).toBe(`9${NBSP}450${NBSP}€`);
    expect(formatAmount(145_050)).toBe(`1${NBSP}450,50${NBSP}€`);
  });

  it('lit une saisie libre en centimes', () => {
    expect(parseAmount('1 450')).toBe(145_000);
    expect(parseAmount('1450,5 €')).toBe(145_050);
    expect(parseAmount(`1${NBSP}450`)).toBe(145_000);
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('beaucoup')).toBeUndefined();
    expect(parseAmount('-10')).toBeUndefined();
  });
});

describe('formatDuration', () => {
  it.each([
    [35, '35 min'],
    [160, '2 h 40'],
    [120, '2 h'],
    [1_500, '1 j 1 h'],
  ])('%i minutes → %s', (minutes, text) => {
    expect(formatDuration(minutes)).toBe(text);
  });
});

describe('cardFooter', () => {
  // Samedi 26 septembre 2026, 10 h à Paris.
  const now = new Date('2026-09-26T08:00:00Z');

  it('signale en rouge un rappel du jour ou en retard', () => {
    expect(cardFooter(lead({ nextFollowUpAt: '2026-09-26T12:00:00Z' }), now)).toEqual({
      text: 'Rappel aujourd’hui à 14h',
      tone: 'red',
    });
    expect(cardFooter(lead({ nextFollowUpAt: '2026-09-25T12:00:00Z' }), now)).toEqual({
      text: 'Rappel en retard',
      tone: 'red',
    });
  });

  it('annonce les rappels à venir', () => {
    expect(cardFooter(lead({ nextFollowUpAt: '2026-09-27T07:00:00Z' }), now)?.text).toBe(
      'Rappel demain matin',
    );
    expect(cardFooter(lead({ nextFollowUpAt: '2026-10-01T08:00:00Z' }), now)?.text).toBe(
      'Rappel jeudi',
    );
  });

  it('met en avant un devis ouvert, sinon la relance', () => {
    const quote = { status: 'QUOTE_SENT' as const };
    expect(cardFooter(lead({ ...quote, quoteViews: 3 }), now)).toEqual({
      text: 'Devis ouvert 3 fois',
      tone: 'green',
    });
    expect(cardFooter(lead({ ...quote, nextFollowUpAt: '2026-09-28T08:00:00Z' }), now)?.text).toBe(
      'Relance dans 2 jours',
    );
  });

  it('affiche le motif de perte, rien pour un nouveau ou un gagné', () => {
    expect(cardFooter(lead({ status: 'LOST', lostReason: 'Budget trop élevé' }), now)?.text).toBe(
      'Motif : budget trop élevé',
    );
    expect(cardFooter(lead({ status: 'NEW' }), now)).toBeNull();
    expect(cardFooter(lead({ status: 'WON' }), now)).toBeNull();
  });
});

describe('formatVisitHistory', () => {
  it('résume les visites avant la demande', () => {
    expect(formatVisitHistory(null, null, '2026-10-02T10:00:00Z')).toBeNull();
    expect(formatVisitHistory(1, '2026-10-02T09:00:00Z', '2026-10-02T10:00:00Z')).toBe(
      'Première visite',
    );
    expect(formatVisitHistory(3, '2026-09-02T09:00:00Z', '2026-10-02T10:00:00Z')).toBe(
      '3e visite, première le 2 sept. (30 jours avant)',
    );
  });
});
