/** Teintes partagées par Badge, IconTile, Avatar, Timeline et ProgressBar. */
export type Tone = 'green' | 'blue' | 'amber' | 'violet' | 'red' | 'neutral' | 'dark';

/** Couleur pleine d'une teinte (pastilles, barres, avatars). */
export const TONE_SOLID: Readonly<Record<Tone, string>> = {
  green: 'bg-primary',
  blue: 'bg-status-new',
  amber: 'bg-status-callback',
  violet: 'bg-status-quote',
  red: 'bg-error',
  neutral: 'bg-status-lost',
  dark: 'bg-ink',
};
