import type { SiteContentInput } from '../site-content.schema';
import { tradeDefinition } from '../trades';
import { plumberModernContent, type PlumberTemplateInput } from './plombier-moderne';

export * from './plombier-moderne';

export interface SiteTemplate {
  /** Libellé affiché à l'onboarding. */
  label: string;
  /** Type schema.org du métier (données structurées). */
  schemaOrgType: string;
  build: (input: PlumberTemplateInput) => SiteContentInput;
}

/** Templates par métier (`Site.trade`). */
export const SITE_TEMPLATES: Readonly<Record<string, SiteTemplate>> = {
  plombier: { label: 'Plombier', schemaOrgType: 'Plumber', build: plumberModernContent },
};

/** Type schema.org d'un métier ; `LocalBusiness` pour un métier sans type dédié. */
export function schemaOrgType(trade: string): string {
  return tradeDefinition(trade).schemaOrgType;
}
