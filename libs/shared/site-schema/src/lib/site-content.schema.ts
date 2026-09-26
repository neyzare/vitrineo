import { z } from 'zod';

/** Version courante du format JSON d'un site. Le schéma complet arrive avec l'étape 06. */
export const SITE_CONTENT_VERSION = 1;

export const siteContentSchema = z.object({
  version: z.literal(SITE_CONTENT_VERSION),
});

export type SiteContent = z.infer<typeof siteContentSchema>;
