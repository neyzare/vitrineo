import { leadSourceLabel } from './labels';

describe('leadSourceLabel', () => {
  it('affiche Google Maps quand la demande en vient, sinon le canal', () => {
    expect(leadSourceLabel('QUOTE_FORM', 'GOOGLE_MAPS')).toBe('Google Maps');
    expect(leadSourceLabel('QUOTE_FORM', 'GOOGLE_SEARCH')).toBe('Formulaire devis');
    expect(leadSourceLabel('CONTACT_FORM', null)).toBe('Formulaire contact');
  });
});
