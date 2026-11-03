import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { LeadStatus } from '@weboria/shared-types';
import { cn } from '../core/cn';
import type { Tone } from '../core/tone';

const TONES: Readonly<Record<Tone, string>> = {
  green: 'bg-badge-green text-badge-green-ink',
  blue: 'bg-badge-blue text-badge-blue-ink',
  amber: 'bg-badge-amber text-badge-amber-ink',
  violet: 'bg-badge-violet text-badge-violet-ink',
  red: 'bg-badge-red text-badge-red-ink',
  neutral: 'bg-badge-neutral text-badge-neutral-ink',
  dark: 'bg-ink text-surface',
};

/** Pastille de texte : statut, source, variation (« ↑ 27 % »), compteur. */
@Component({
  selector: 'vt-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': 'classes()' },
  template: `<ng-content />`,
})
export class Badge {
  readonly tone = input<Tone>('neutral');
  readonly userClass = input<string>('', { alias: 'class' });

  protected readonly classes = computed(() =>
    cn(
      'inline-flex items-center gap-1.5 rounded-full px-[9px] py-[3px] text-xs font-semibold whitespace-nowrap',
      TONES[this.tone()],
      this.userClass(),
    ),
  );
}

/** Libellé et teinte de chaque statut de prospect (maquettes Prospects). */
export const LEAD_STATUS_BADGES: Readonly<Record<LeadStatus, { label: string; tone: Tone }>> = {
  NEW: { label: 'Nouveau', tone: 'blue' },
  TO_CALL: { label: 'À rappeler', tone: 'amber' },
  QUOTE_SENT: { label: 'Devis envoyé', tone: 'violet' },
  WON: { label: 'Gagné', tone: 'green' },
  LOST: { label: 'Perdu', tone: 'neutral' },
};

/** Badge de statut d'un prospect : `<vt-status-badge status="QUOTE_SENT" />`. */
@Component({
  selector: 'vt-status-badge',
  imports: [Badge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  template: `<vt-badge [tone]="badge().tone">{{ badge().label }}</vt-badge>`,
})
export class StatusBadge {
  readonly status = input.required<LeadStatus>();

  protected readonly badge = computed(() => LEAD_STATUS_BADGES[this.status()]);
}
