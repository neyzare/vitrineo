import {
  activityStepSchema,
  buildOnboardingContent,
  defaultCopy,
  legalAnswersSchema,
} from './onboarding';
import type { SiteContent } from './site-content.schema';
import type { SiteModel, SiteModelId } from './models';
import { tradeDefinition } from './trades';

/**
 * Contenu du site d'exemple d'un modèle (`modele-<id>.<domaine>`), construit comme un vrai site
 * à l'inscription : textes par défaut du métier, composition du modèle, entreprise fictive.
 */
export function modelSampleContent(
  model: SiteModel,
  /** Stockage public : le site d'exemple montre 6 photos de la banque du métier. */
  stockBaseUrl?: string,
): SiteContent {
  const { trade, name, city } = model.sample;
  const definition = tradeDefinition(trade);
  const activity = activityStepSchema.parse({
    businessName: name,
    phone: '02 00 00 00 00',
    zone: `${city} et alentours`,
    services: definition.services.slice(0, 4),
    emergency: definition.emergency,
  });
  const legal = legalAnswersSchema.parse({
    // SIRET fictif (clé de Luhn valide, numéro jamais attribué : que des zéros).
    siret: '000 000 000 00000',
    legalName: `${name} (entreprise fictive)`,
    legalForm: 'EI',
    director: 'Exemple',
    street: '1 place de l’Exemple',
    postalCode: '00000',
    city,
  });
  return buildOnboardingContent(
    {
      trade: { trade },
      activity,
      legal,
      model: { model: model.id as SiteModelId },
      style: {
        style: model.composition.style,
        primaryColor: model.primaryColor,
        font: model.font,
        photos: 6,
      },
    },
    defaultCopy({ trade }, activity, city),
    { stockBaseUrl },
  );
}
