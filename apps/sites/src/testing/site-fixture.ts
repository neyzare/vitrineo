import { plumberModernContent, siteContentSchema } from '@weboria/site-schema';
import type { RenderedSite } from '../app/core/site';

/** Site publié de test (template plombier), personnalisable par nom et domaine. */
export function siteFixture(
  name = 'Plomberie Martin',
  canonicalHost = 'plomberie-martin.fr',
): RenderedSite {
  const content = siteContentSchema.parse(
    plumberModernContent({
      business: {
        name,
        phone: '02 38 12 34 56',
        email: 'contact@example.fr',
        address: { street: '14 rue des Carmes', postalCode: '45000', city: 'Orléans' },
        hours: [{ days: ['MONDAY', 'TUESDAY', 'WEDNESDAY'], opens: '08:00', closes: '19:00' }],
        legal: {
          legalName: `${name} EURL`,
          legalForm: 'EURL',
          siret: '81234567800019',
          director: 'Julien Martin',
          insurance: { insurer: 'MAAF Pro', policyNumber: 'DEC-1' },
        },
      },
      cities: ['Orléans', 'Olivet'],
    }),
  );
  return {
    siteId: `site-${name}`,
    name,
    trade: 'plombier',
    style: 'MODERN',
    primaryColor: '#0B3B33',
    canonicalHost,
    publishedAt: '2026-09-24T07:00:00.000Z',
    retentionMonths: 36,
    content,
  };
}
