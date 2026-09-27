import { ChangeDetectionStrategy, Component } from '@angular/core';

/** Mise en page commune des pages légales (texte long, lisible). */
@Component({
  selector: 'vs-legal-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class:
      'mx-auto flex max-w-3xl flex-col gap-8 px-5 py-12 text-[15px] leading-relaxed text-ink-2 sm:px-8 lg:py-16 [&_h2]:font-display [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-ink [&_section]:flex [&_section]:flex-col [&_section]:gap-2',
  },
  template: `<ng-content />`,
})
export class LegalPage {}
