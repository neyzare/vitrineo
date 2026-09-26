import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { type Tone, TONE_SOLID } from '../core/tone';

export interface TimelineItem {
  label: string;
  /** Date affichée telle quelle (« 24 sept., 21:10 »). */
  dateLabel: string;
  /** Valeur ISO pour l'attribut `datetime`, si disponible. */
  datetime?: string;
  tone?: Tone;
}

/** Historique vertical (fiche prospect), du plus récent au plus ancien. */
@Component({
  selector: 'vt-timeline',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <ol class="flex flex-col">
      @for (item of items(); track $index; let last = $last) {
        <li class="flex items-start gap-3">
          <span class="flex flex-col items-center gap-1 pt-1" aria-hidden="true">
            <span class="size-2.5 shrink-0 rounded-full" [class]="toneClass(item)"></span>
            @if (!last) {
              <span class="h-[26px] w-0.5 rounded-[1px] bg-line"></span>
            }
          </span>
          <span class="flex flex-col gap-0.5 pb-1">
            <span class="text-[13px] text-ink-2">{{ item.label }}</span>
            <time class="text-xs text-faint" [attr.datetime]="item.datetime ?? null">{{
              item.dateLabel
            }}</time>
          </span>
        </li>
      }
    </ol>
  `,
})
export class Timeline {
  readonly items = input.required<readonly TimelineItem[]>();

  protected toneClass(item: TimelineItem): string {
    return TONE_SOLID[item.tone ?? 'neutral'];
  }
}
