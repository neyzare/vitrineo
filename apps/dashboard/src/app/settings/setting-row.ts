import { ChangeDetectionStrategy, Component, input } from '@angular/core';

let nextRowId = 0;

/**
 * Ligne de réglage (maquette Paramètres) : titre, explication, contrôle projeté à droite.
 * Le contrôle se nomme par `aria-labelledby` = `labelId` et `aria-describedby` = `hintId`.
 */
@Component({
  selector: 'vt-setting-row',
  exportAs: 'vtSettingRow',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class:
      'flex flex-col gap-3 border-b border-line-soft py-4 last:border-b-0 last:pb-0 sm:flex-row sm:items-center sm:gap-5',
  },
  template: `
    <div class="flex flex-1 flex-col gap-[3px]">
      <span [id]="labelId" class="text-sm font-semibold text-ink">{{ label() }}</span>
      <span [id]="hintId" class="text-[13px] leading-[1.45] text-muted">
        {{ description() }}
        <ng-content select="[rowNote]" />
      </span>
    </div>
    <div class="flex shrink-0 items-center gap-2.5">
      <ng-content />
    </div>
  `,
})
export class SettingRow {
  readonly label = input.required<string>();
  readonly description = input<string>();

  private readonly uid = `vt-setting-${nextRowId++}`;
  readonly labelId = `${this.uid}-label`;
  readonly hintId = `${this.uid}-hint`;
}
