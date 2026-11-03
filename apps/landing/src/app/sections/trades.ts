import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TRADES } from '@weboria/site-schema';
import { IconTile, type IconTileTone, type WeboriaIconName } from '@weboria/ui';
import { LandingLinks } from '../core/links';
import { SectionHeading } from './section-heading';

interface TradeCard {
  key: keyof typeof TRADES;
  hint: string;
  icon: WeboriaIconName;
  tone: IconTileTone;
}

/** Métiers mis en avant, dans l'ordre de la maquette Main. */
const FEATURED: readonly TradeCard[] = [
  {
    key: 'plombier',
    hint: 'Urgences, devis, zone d’intervention',
    icon: 'lucideWrench',
    tone: 'blue',
  },
  { key: 'electricien', hint: 'Dépannage, certifications', icon: 'lucideZap', tone: 'amber-soft' },
  { key: 'chauffagiste', hint: 'Entretien, contrats annuels', icon: 'lucideClock', tone: 'red' },
  {
    key: 'menuisier',
    hint: 'Réalisations, sur-mesure',
    icon: 'lucidePanelsTopLeft',
    tone: 'violet',
  },
  { key: 'peintre', hint: 'Avant et après, devis', icon: 'lucidePalette', tone: 'primary-soft' },
  { key: 'paysagiste', hint: 'Saisons, entretien', icon: 'lucideMapPin', tone: 'primary-soft' },
  { key: 'coiffeur', hint: 'Rendez-vous, tarifs', icon: 'lucideSmile', tone: 'violet' },
  { key: 'estheticienne', hint: 'Soins, cartes cadeaux', icon: 'lucideStar', tone: 'red' },
];

/** Métiers réels hors « Autre métier » : le lien annonce le nombre exact des autres modèles. */
export const OTHER_TRADES_COUNT =
  Object.keys(TRADES).filter((key) => key !== 'autre').length - FEATURED.length;

/** Grille des modèles par métier (maquette Main), libellés repris des templates réels. */
@Component({
  selector: 'vl-trades',
  imports: [IconTile, SectionHeading],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block bg-background' },
  template: `
    <section
      id="metiers"
      class="mx-auto flex w-full max-w-[1248px] flex-col items-center gap-12 px-6 py-16 lg:py-24"
      aria-labelledby="metiers-title"
    >
      <vl-section-heading
        headingId="metiers-title"
        title="Un modèle taillé pour votre activité"
        subtitle="Chaque modèle intègre ce dont votre métier a vraiment besoin."
      />
      <ul class="grid w-full gap-4 sm:grid-cols-2 lg:grid-cols-4">
        @for (trade of featured; track trade.key) {
          <li class="flex items-center gap-3.5 rounded-card border border-line bg-surface p-[18px]">
            <vt-icon-tile [icon]="trade.icon" [tone]="trade.tone" size="lg" />
            <span class="flex flex-col gap-[3px]">
              <span class="text-base leading-[normal] font-semibold">{{ label(trade) }}</span>
              <span class="text-[13px] leading-[normal] text-muted">{{ trade.hint }}</span>
            </span>
          </li>
        }
      </ul>
      <a
        class="py-2 text-base font-semibold text-primary hover:text-primary-dark"
        [href]="links.signup"
        >Et {{ others }} autres métiers, à choisir en créant votre site</a
      >
    </section>
  `,
})
export class Trades {
  protected readonly links = inject(LandingLinks);
  protected readonly featured = FEATURED;
  protected readonly others = OTHER_TRADES_COUNT;

  protected label(trade: TradeCard): string {
    return TRADES[trade.key].label;
  }
}
