import { leadWhere } from './leads.service';

describe('leadWhere', () => {
  const siteId = '0198f7a2-0000-7000-8000-000000000001';

  it('filtre toujours par site', () => {
    expect(leadWhere(siteId, {})).toEqual({ siteId });
  });

  it('combine statut, source et recherche sans perdre le site', () => {
    const where = leadWhere(siteId, { status: 'WON', source: 'GOOGLE_MAPS', q: '  Moreau ' });
    expect(where).toMatchObject({ siteId, status: 'WON', trafficSource: 'GOOGLE_MAPS' });
    expect(where.OR).toContainEqual({ name: { contains: 'Moreau', mode: 'insensitive' } });
  });

  it('ignore une recherche vide', () => {
    expect(leadWhere(siteId, { q: '   ' })).toEqual({ siteId });
  });
});
