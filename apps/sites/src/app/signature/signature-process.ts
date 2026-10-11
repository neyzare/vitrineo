import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { SITE } from '../core/site';
import { siteSteps } from './signature';

/** « Comment ça se passe » : trois étapes, selon la façon dont le métier est contacté. */
@Component({
  selector: 'vs-signature-process',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'sig-process block bg-background' },
  template: `
    <div class="mx-auto flex max-w-6xl flex-col gap-12 px-5 py-20 sm:px-8 lg:py-28">
      <h2
        class="section-title font-display text-3xl font-bold tracking-[-0.02em] text-ink sm:text-4xl"
      >
        Comment ça se passe
      </h2>
      <ol class="grid gap-10 md:grid-cols-3 md:gap-8">
        @for (step of steps; track step.title; let i = $index) {
          <li class="sig-step flex flex-col gap-4">
            <span class="sig-step-number font-display" aria-hidden="true">0{{ i + 1 }}</span>
            <h3 class="font-display text-2xl text-ink">{{ step.title }}</h3>
            <p class="text-base leading-relaxed text-muted">{{ step.text }}</p>
          </li>
        }
      </ol>
    </div>
  `,
})
export class SignatureProcess {
  private readonly site = inject(SITE);
  protected readonly steps = siteSteps(this.site.trade);
}
