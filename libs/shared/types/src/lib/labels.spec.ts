import { leadEventLabel, leadSourceLabel } from './labels';

describe('leadSourceLabel', () => {
  it('affiche Google Maps quand la demande en vient, sinon le canal', () => {
    expect(leadSourceLabel('QUOTE_FORM', 'GOOGLE_MAPS')).toBe('Google Maps');
    expect(leadSourceLabel('QUOTE_FORM', 'GOOGLE_SEARCH')).toBe('Formulaire devis');
    expect(leadSourceLabel('CONTACT_FORM', null)).toBe('Formulaire contact');
  });
});

describe('leadEventLabel', () => {
  it('précise la demande reçue selon le canal', () => {
    expect(leadEventLabel({ type: 'LEAD_RECEIVED', data: null }, 'QUOTE_FORM')).toBe(
      'Demande reçue via le formulaire de devis',
    );
    expect(leadEventLabel({ type: 'LEAD_RECEIVED', data: null }, 'MANUAL')).toBe(
      'Prospect ajouté à la main',
    );
  });

  it('affiche la durée des appels quand elle est connue', () => {
    expect(
      leadEventLabel({ type: 'CALL_OUTBOUND', data: { durationSec: 360 } }, 'QUOTE_FORM'),
    ).toBe('Appel sortant de 6 minutes');
    expect(leadEventLabel({ type: 'CALL_INBOUND', data: { durationSec: 20 } }, 'QUOTE_FORM')).toBe(
      'Appel reçu de moins d’une minute',
    );
    expect(leadEventLabel({ type: 'CALL_OUTBOUND', data: null }, 'QUOTE_FORM')).toBe(
      'Appel sortant',
    );
  });

  it('distingue les contacts lancés depuis la fiche', () => {
    expect(
      leadEventLabel({ type: 'CALL_OUTBOUND', data: { via: 'dashboard' } }, 'QUOTE_FORM'),
    ).toBe('Appel lancé depuis Weboria');
    expect(leadEventLabel({ type: 'SMS_SENT', data: { via: 'dashboard' } }, 'QUOTE_FORM')).toBe(
      'SMS écrit depuis Weboria',
    );
  });

  it('décrit les changements de statut', () => {
    expect(
      leadEventLabel({ type: 'STATUS_CHANGED', data: { from: 'NEW', to: 'WON' } }, 'QUOTE_FORM'),
    ).toBe('Statut changé : Nouveau → Gagné');
  });
});
