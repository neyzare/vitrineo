import type { LeadBoardColumn, LeadListItem } from '@weboria/shared-types';
import { moveLead } from './leads-board';

function item(id: string, status: LeadListItem['status']): LeadListItem {
  return {
    id,
    name: id,
    subject: 'Demande',
    phone: null,
    city: null,
    isUrgent: false,
    channel: 'QUOTE_FORM',
    trafficSource: null,
    status,
    amountCents: null,
    nextFollowUpAt: null,
    lostReason: null,
    receivedAt: '2026-09-20T10:00:00Z',
    statusChangedAt: '2026-09-20T10:00:00Z',
    quoteViews: 0,
  };
}

const columns: LeadBoardColumn[] = [
  { status: 'NEW', total: 2, items: [item('a', 'NEW'), item('b', 'NEW')] },
  { status: 'WON', total: 5, items: [item('c', 'WON')] },
];

describe('moveLead', () => {
  it('déplace la carte, change son statut et met les totaux à jour', () => {
    const now = new Date('2026-09-27T10:00:00Z');
    const result = moveLead(columns, 'a', 'WON', 1, now);
    expect(result[0]).toMatchObject({ total: 1, items: [{ id: 'b' }] });
    expect(result[1]?.total).toBe(6);
    expect(result[1]?.items.map((lead) => lead.id)).toEqual(['c', 'a']);
    expect(result[1]?.items[1]).toMatchObject({
      status: 'WON',
      statusChangedAt: now.toISOString(),
    });
  });

  it('ne modifie pas les colonnes d’origine (retour arrière possible)', () => {
    moveLead(columns, 'a', 'WON', 0);
    expect(columns[0]?.items.map((lead) => lead.id)).toEqual(['a', 'b']);
    expect(columns[1]?.total).toBe(5);
  });

  it('annule un seul déplacement sans défaire les autres (échec de l’un des deux)', () => {
    const afterA = moveLead(columns, 'a', 'WON', 0);
    const afterB = moveLead(afterA, 'b', 'WON', 0);
    // L'enregistrement de A échoue : A revient à sa place, B reste gagné.
    const reverted = moveLead(afterB, 'a', 'NEW', 0);
    expect(reverted[0]?.items.map((lead) => lead.id)).toEqual(['a']);
    expect(reverted[1]?.items.map((lead) => lead.id)).toEqual(['b', 'c']);
    expect(reverted.map((column) => column.total)).toEqual([1, 6]);
  });

  it('ignore un prospect inconnu ou déjà dans la colonne', () => {
    expect(moveLead(columns, 'z', 'WON', 0)).toEqual(columns);
    expect(moveLead(columns, 'a', 'NEW', 0)).toEqual(columns);
  });
});
