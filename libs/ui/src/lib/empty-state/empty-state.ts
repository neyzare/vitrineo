import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { WeboriaIconName } from '../core/icons';
import { IconTile } from '../icon-tile/icon-tile';

/** État vide (liste sans prospect, aucun conseil) : icône, titre, texte et action projetée. */
@Component({
  selector: 'vt-empty-state',
  imports: [IconTile],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'flex flex-col items-center gap-3 px-6 py-10 text-center',
    '[attr.title]': 'null',
  },
  template: `
    <vt-icon-tile [icon]="icon()" size="lg" />
    <h3 class="text-base font-semibold text-ink">{{ title() }}</h3>
    @if (description()) {
      <p class="max-w-sm text-sm text-muted">{{ description() }}</p>
    }
    <div class="mt-1 flex flex-wrap justify-center gap-2">
      <ng-content />
    </div>
  `,
})
export class EmptyState {
  readonly icon = input<WeboriaIconName>('lucideInbox');
  readonly title = input.required<string>();
  readonly description = input<string>();
}
