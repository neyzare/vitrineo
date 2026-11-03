import { stylePlan, type SiteStyle } from '@weboria/shared-types';
import { findSection, type SiteContent, tradeDefinition, WEEK_DAYS } from '@weboria/site-schema';
import { formatRating } from '../core/format';

/**
 * Mise en page « signature » des styles Premium (étape 25) : l'accueil gagne une introduction
 * avec chiffres clés, un bandeau défilant et les étapes d'une prise en charge. Tout vient des
 * vraies données du site (textes, services, horaires, note Google) : rien d'inventé.
 */
export function isSignature(style: SiteStyle | undefined): boolean {
  return !!style && stylePlan(style) === 'premium';
}

export interface Fact {
  label: string;
  value: string;
}

/** Chiffres clés vérifiables, dans l'ordre d'intérêt ; quatre au plus. */
export function siteFacts(content: SiteContent, trade: string): Fact[] {
  const facts: Fact[] = [{ label: 'Adresse', value: content.business.address.city }];
  const services = findSection(content, 'services')?.items.length ?? 0;
  if (services > 1) facts.push({ label: 'Prestations', value: String(services) });
  const open = new Set(content.business.hours.flatMap((slot) => slot.days));
  if (open.size) facts.push({ label: 'Ouvert', value: `${open.size} j / ${WEEK_DAYS.length}` });
  const google = findSection(content, 'reviews')?.googleSummary;
  if (google) {
    facts.push({
      label: `${google.count} avis Google`,
      value: `${formatRating(google.rating)} / 5`,
    });
  } else if (tradeDefinition(trade).contactMode === 'appointment') {
    facts.push({ label: 'Accueil', value: 'Sur rendez-vous' });
  }
  return facts.slice(0, 4);
}

export interface Step {
  title: string;
  text: string;
}

/** Étapes d'une prise en charge, selon la façon dont le métier est contacté. */
export function siteSteps(trade: string): Step[] {
  switch (tradeDefinition(trade).contactMode) {
    case 'appointment':
      return [
        {
          title: 'Vous prenez contact',
          text: 'Par téléphone ou avec le formulaire, en quelques secondes.',
        },
        {
          title: 'Nous fixons le rendez-vous',
          text: 'Au moment qui vous convient, confirmé personnellement.',
        },
        {
          title: 'Nous prenons soin de vous',
          text: 'Un moment pensé pour vous, du début à la fin.',
        },
      ];
    case 'quote':
      return [
        {
          title: 'Vous décrivez votre besoin',
          text: 'Par téléphone ou avec le formulaire, photos à l’appui si besoin.',
        },
        {
          title: 'Nous vous proposons un devis',
          text: 'Clair et détaillé, après avoir bien compris votre demande.',
        },
        {
          title: 'Nous réalisons le travail',
          text: 'À la date convenue ensemble, avec le même soin du début à la fin.',
        },
      ];
    default:
      return [
        {
          title: 'Vous nous écrivez',
          text: 'Par téléphone ou avec le formulaire, quand vous le souhaitez.',
        },
        {
          title: 'Nous vous répondons',
          text: 'Rapidement, pour organiser votre venue ou votre événement.',
        },
        {
          title: 'Nous vous accueillons',
          text: 'Avec le même plaisir, que vous veniez seul ou à quarante.',
        },
      ];
  }
}
