import { LANDING_CONTENT } from '../../landing.config';

export interface NavLink {
  label: string;
  href: string;
}

/**
 * Ancres de la page d'accueil, préfixées par `/` pour fonctionner depuis les pages légales.
 * « Exemples » n'apparaît que si une page d'exemples est configurée.
 */
export const NAV_LINKS: readonly NavLink[] = [
  { label: 'Fonctionnalités', href: '/#fonctionnalites' },
  { label: 'Métiers', href: '/#metiers' },
  { label: 'Modèles', href: '/modeles/' },
  { label: 'Tarifs', href: '/#tarifs' },
  ...(LANDING_CONTENT.links.examples
    ? [{ label: 'Exemples', href: LANDING_CONTENT.links.examples }]
    : []),
  { label: 'Questions', href: '/#questions' },
];
