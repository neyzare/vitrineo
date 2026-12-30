/**
 * Contenus marketing de la landing qui dépendent de l'activité réelle de Weboria. Une valeur
 * `null` masque l'élément : la page n'affiche jamais de chiffre ni de témoignage inventé.
 * Les adresses (landing, tableau de bord) viennent de l'environnement : `core/landing-env.ts`.
 */
export interface LandingContent {
  /** « Déjà [NOMBRE] indépendants en ligne avec Weboria » : nombre réel de sites en ligne. */
  customersCount: number | null;
  /** Durée de l'essai gratuit, s'il existe (« 14 jours pour l'essayer gratuitement »). */
  trialDays: number | null;
  /** Témoignage d'un vrai client, avec son accord. */
  testimonial: { quote: string; name: string; role: string } | null;
  /** Adresse de la formule « Sur devis » (carte des tarifs) ; absente : carte masquée. */
  quoteEmail: string | null;
  /** Pages externes du pied de page et de la navigation ; absentes : liens masqués. */
  links: {
    examples: string | null;
    blog: string | null;
    localSeoGuide: string | null;
    helpCenter: string | null;
  };
}

export const LANDING_CONTENT: LandingContent = {
  customersCount: null,
  trialDays: null,
  testimonial: null,
  quoteEmail: 'contact@vitrio.fr',
  links: {
    examples: null,
    blog: null,
    localSeoGuide: null,
    helpCenter: null,
  },
};
