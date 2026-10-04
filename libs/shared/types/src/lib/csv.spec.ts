import { csvCell, type CsvLead, leadsToCsv } from './csv';

const lead: CsvLead = {
  receivedAt: new Date('2026-09-22T16:42:00Z'),
  name: 'Camille Moreau',
  customerType: 'INDIVIDUAL',
  phone: '06 12 34 56 78',
  email: 'camille.moreau@mail.fr',
  city: 'Olivet',
  postalCode: '45160',
  subject: 'Ballon thermodynamique',
  message: 'Bonjour ; mon ballon "chauffe" mal.\nMerci',
  isUrgent: false,
  channel: 'QUOTE_FORM',
  trafficSource: 'GOOGLE_SEARCH',
  searchQuery: 'chauffe-eau thermodynamique prix',
  status: 'QUOTE_SENT',
  amountCents: 145_050,
  nextFollowUpAt: null,
  lostReason: null,
  note: null,
};

describe('leadsToCsv', () => {
  it('produit un CSV pour Excel en français (BOM, « ; », CRLF)', () => {
    const csv = leadsToCsv([lead]);
    expect(csv.startsWith('﻿Reçu le;Nom;Type de client;')).toBe(true);
    expect(csv.endsWith('\r\n')).toBe(true);
    expect(csv.split('\r\n')).toHaveLength(3);
  });

  it('écrit dates, libellés et montants à la française', () => {
    const row = leadsToCsv([lead]).split('\r\n')[1] ?? '';
    expect(row).toContain('22/09/2026 18:42');
    expect(row).toContain(';Particulier;');
    expect(row).toContain(';Formulaire devis;Recherche Google;');
    expect(row).toContain(';Devis envoyé;1450,50;');
  });

  it('met entre guillemets les valeurs avec « ; », guillemets ou retours à la ligne', () => {
    expect(leadsToCsv([lead])).toContain('"Bonjour ; mon ballon ""chauffe"" mal.\nMerci"');
  });
});

describe('csvCell', () => {
  it.each([
    '=HYPERLINK("http://x")',
    '  =HYPERLINK("http://x")',
    '+33 6 12',
    '-1+1',
    '@SUM(A1)',
    '\tcmd',
  ])('neutralise la formule %s', (value) => {
    expect(csvCell(value).replace(/^"/, '').startsWith("'")).toBe(true);
  });

  it('laisse les valeurs ordinaires intactes', () => {
    expect(csvCell('Olivet')).toBe('Olivet');
  });
});
