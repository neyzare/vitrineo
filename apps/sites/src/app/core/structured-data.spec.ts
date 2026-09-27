import { siteFixture } from '../../testing/site-fixture';
import { localBusinessJsonLd, serializeJsonLd } from './structured-data';

describe('localBusinessJsonLd', () => {
  it('décrit un plombier avec adresse, zone et horaires', () => {
    const data = localBusinessJsonLd(siteFixture());
    expect(data).toMatchObject({
      '@type': 'Plumber',
      name: 'Plomberie Martin',
      url: 'https://plomberie-martin.fr/',
      address: { postalCode: '45000', addressLocality: 'Orléans' },
      areaServed: [
        { '@type': 'City', name: 'Orléans' },
        { '@type': 'City', name: 'Olivet' },
      ],
      openingHoursSpecification: [
        { dayOfWeek: ['Monday', 'Tuesday', 'Wednesday'], opens: '08:00' },
      ],
    });
    // Aucun avis synchronisé : pas de note inventée.
    expect(data).not.toHaveProperty('aggregateRating');
  });
});

describe('serializeJsonLd', () => {
  it('rend impossible la fermeture du <script> depuis un texte saisi', () => {
    const json = serializeJsonLd({ name: '</script><script>alert(1)</script> & co  ' });
    expect(json).not.toContain('</script>');
    expect(json).not.toContain('<');
    expect(json).not.toContain(' ');
    expect(JSON.parse(json)).toEqual({ name: '</script><script>alert(1)</script> & co  ' });
  });
});
