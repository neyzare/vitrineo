import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Titre de page (Bricolage 30), sous-titre et actions projetées à droite. */
@Component({
  selector: 'vt-page-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-4 sm:flex-row sm:items-end', '[attr.title]': 'null' },
  template: `
    <div class="flex flex-1 flex-col gap-1.5">
      <h1 class="font-display text-[26px] font-bold tracking-[-0.02em] text-ink sm:text-[30px]">
        {{ title() }}
      </h1>
      @if (subtitle()) {
        <p class="text-[15px] text-muted">{{ subtitle() }}</p>
      }
    </div>
    <div class="flex flex-wrap items-center gap-3">
      <ng-content />
    </div>
  `,
})
export class PageHeader {
  readonly title = input.required<string>();
  readonly subtitle = input<string>();
}
