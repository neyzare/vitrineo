import { parseAdviceAction } from '@weboria/shared-types';
import { adviceLink } from './advice-actions';
import { reportMonthLabel } from './advice-page';
import { reportTiles } from './report-page';

describe('actions des conseils', () => {
  it('mène chaque action au bon écran', () => {
    expect(adviceLink({ type: 'ADD_SECTION', section: 'emergency' })).toEqual({
      label: 'Ajouter la section',
      link: '/mon-site',
    });
    expect(adviceLink({ type: 'REPLY_REVIEWS' })?.link).toBe('/conseils/avis');
    expect(adviceLink({ type: 'OPEN_SCREEN', screen: 'visibilite' })?.link).toBe('/visibilite');
    expect(adviceLink({ type: 'ENABLE_SMS_REMINDER' })).toEqual({
      label: 'Voir mes rappels',
      link: '/prospects',
    });
    expect(adviceLink(null)).toBeNull();
  });

  it('ignore une action mal formée lue en base', () => {
    expect(parseAdviceAction({ type: 'OPEN_SCREEN', screen: 'ailleurs' })).toBeNull();
    expect(parseAdviceAction({ type: 'OPEN_PAGE', path: 'https://pirate.example' })).toBeNull();
    expect(parseAdviceAction('texte')).toBeNull();
  });
});

describe('rapport mensuel', () => {
  it('nomme le mois', () => {
    expect(reportMonthLabel('2026-09-01')).toBe('Septembre 2026');
  });

  it('affiche les chiffres et leur évolution, sans ceux qui manquent', () => {
    expect(
      reportTiles({
        leads: 14,
        leadsPrevious: 11,
        callClicks: 23,
        callClicksPrevious: 20,
        averagePosition: 7.4,
        averagePositionPrevious: 8.6,
      }),
    ).toEqual([
      { label: 'Demandes reçues', value: '14', detail: '+3 sur un mois' },
      { label: 'Appels depuis le site', value: '23', detail: '+15 % sur un mois' },
      { label: 'Position moyenne Google', value: '7,4', detail: 'gagne 1,2 place' },
    ]);
    expect(reportTiles({ leads: 6 })).toEqual([
      { label: 'Demandes reçues', value: '6', detail: null },
    ]);
  });
});
