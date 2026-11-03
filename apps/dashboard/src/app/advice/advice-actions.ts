import type { AdviceAction, AdviceItem } from '@weboria/shared-types';
import type { IconTileTone, WeboriaIconName } from '@weboria/ui';

/** Bouton principal d'un conseil : libellé et écran du dashboard qu'il ouvre. */
export interface AdviceLink {
  label: string;
  link: string;
  icon?: WeboriaIconName;
}

const SCREEN_LINKS: Readonly<Record<string, AdviceLink>> = {
  prospects: { label: 'Voir mes prospects', link: '/prospects' },
  visibilite: { label: 'Voir ma visibilité', link: '/visibilite' },
  'mon-site': { label: 'Modifier mon site', link: '/mon-site' },
};

/**
 * Action d'un conseil → écran (maquette AppConseils). Le rappel par SMS se règle dans les
 * Paramètres (écran à venir) : en attendant, le bouton mène aux demandes à rappeler.
 */
export function adviceLink(action: AdviceAction | null, applied = false): AdviceLink | null {
  switch (action?.type) {
    case 'ADD_SECTION':
      return applied
        ? { label: 'Voir mon site', link: '/mon-site' }
        : { label: 'Ajouter la section', link: '/mon-site' };
    case 'OPEN_PAGE':
      return { label: 'Voir la page', link: '/mon-site' };
    case 'REPLY_REVIEWS':
      return { label: 'Rédiger avec l’IA', link: '/conseils/avis', icon: 'lucideSparkles' };
    case 'ENABLE_SMS_REMINDER':
      return { label: 'Voir mes rappels', link: '/prospects' };
    case 'OPEN_SCREEN':
      return SCREEN_LINKS[action.screen] ?? null;
    default:
      return null;
  }
}

/** Pastille d'un conseil, selon ce qu'il propose (couleurs de la maquette). */
export function adviceTile(advice: AdviceItem): { icon: WeboriaIconName; tone: IconTileTone } {
  const tile = actionTile(advice);
  // Appliqué : même icône, en vert (maquette).
  return advice.status === 'APPLIED' ? { icon: tile.icon, tone: 'primary-soft' } : tile;
}

function actionTile(advice: AdviceItem): { icon: WeboriaIconName; tone: IconTileTone } {
  switch (advice.action?.type) {
    case 'ADD_SECTION':
      return advice.action.section === 'gallery'
        ? { icon: 'lucideImage', tone: 'amber-soft' }
        : { icon: 'lucideZap', tone: 'amber-soft' };
    case 'OPEN_PAGE':
      return { icon: 'lucideImage', tone: 'amber-soft' };
    case 'REPLY_REVIEWS':
      return { icon: 'lucideStar', tone: 'violet' };
    case 'ENABLE_SMS_REMINDER':
      return { icon: 'lucideClock', tone: 'blue' };
    case 'OPEN_SCREEN':
      return advice.action.screen === 'visibilite'
        ? { icon: 'lucideTrendingUp', tone: 'blue' }
        : advice.action.screen === 'prospects'
          ? { icon: 'lucideUsers', tone: 'blue' }
          : { icon: 'lucidePanelsTopLeft', tone: 'primary-soft' };
    default:
      return { icon: 'lucideSparkles', tone: 'primary-soft' };
  }
}
