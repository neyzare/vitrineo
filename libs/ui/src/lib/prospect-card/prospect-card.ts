import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { LeadStatus } from '@weboria/shared-types';
import { Avatar } from '../avatar/avatar';
import { Badge } from '../badge/badge';
import { type Tone, TONE_SOLID } from '../core/tone';

const STATUS_DOT: Readonly<Record<LeadStatus, string>> = {
  NEW: 'bg-status-new',
  TO_CALL: 'bg-status-callback',
  QUOTE_SENT: 'bg-status-quote',
  WON: 'bg-status-won',
  LOST: 'bg-status-lost',
};

/**
 * Carte de prospect d'une colonne du kanban (maquette Prospects). Toute la carte est un
 * bouton qui émet `open`.
 */
@Component({
  selector: 'vt-prospect-card',
  imports: [Avatar, Badge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <button
      type="button"
      class="flex w-full cursor-pointer flex-col gap-2.5 rounded-tile border border-line bg-surface p-3.5 text-left text-ink shadow-card transition-colors hover:border-field-border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      (click)="open.emit()"
    >
      <span class="flex w-full items-center gap-2">
        <vt-avatar [name]="name()" size="xs" [color]="avatarColor()" />
        <span class="line-clamp-2 flex-1 text-[13px] font-semibold">{{ name() }}</span>
        <span class="shrink-0 self-start pt-px text-[11px] text-faint">{{ dateLabel() }}</span>
      </span>
      <span class="text-[13px] leading-snug text-ink-2">{{ subject() }}</span>
      @if (sourceLabel() || amountLabel() || tag()) {
        <span class="flex flex-wrap gap-1.5">
          @if (sourceLabel()) {
            <vt-badge>{{ sourceLabel() }}</vt-badge>
          }
          @if (tag()) {
            <vt-badge tone="red">{{ tag() }}</vt-badge>
          }
          @if (amountLabel()) {
            <vt-badge tone="green">{{ amountLabel() }}</vt-badge>
          }
        </span>
      }
      @if (footer()) {
        <span
          class="flex w-full items-center gap-1.5 border-t border-line-soft pt-2.5 text-xs text-muted"
        >
          <span
            class="size-1.5 shrink-0 rounded-full"
            [class]="dotClass()"
            aria-hidden="true"
          ></span>
          {{ footer() }}
        </span>
      }
    </button>
  `,
})
export class ProspectCard {
  readonly name = input.required<string>();
  readonly subject = input.required<string>();
  readonly status = input.required<LeadStatus>();
  readonly dateLabel = input<string>();
  readonly sourceLabel = input<string>();
  readonly amountLabel = input<string>();
  /** Étiquette mise en avant (« Urgent »). */
  readonly tag = input<string>();
  /** Ligne du bas : relance, motif de perte… */
  readonly footer = input<string>();
  /** Couleur de la pastille de la ligne du bas (rouge : relance en retard) ; sinon celle du statut. */
  readonly footerTone = input<Tone>();
  readonly avatarColor = input<string>();

  readonly open = output<void>();

  protected readonly dotClass = computed(() => {
    const tone = this.footerTone();
    return tone ? TONE_SOLID[tone] : STATUS_DOT[this.status()];
  });
}
