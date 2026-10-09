import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { SITE } from '../core/site';
import { siteFacts } from './signature';

/** Introduction signature : la présentation de l'entreprise en grand, puis ses chiffres clés. */
@Component({
  selector: 'vs-signature-intro',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'sig-intro block bg-surface' },
  template: `
    <div class="mx-auto flex max-w-6xl flex-col gap-14 px-5 py-20 sm:px-8 lg:py-28">
      <div class="grid gap-6 md:grid-cols-[1fr_3fr] md:gap-14">
        <p class="sig-eyebrow">{{ site.content.business.name }}</p>
        <p class="sig-statement font-display text-ink">{{ site.content.seo.description }}</p>
      </div>
      @if (facts.length > 1) {
        <dl class="sig-facts grid grid-cols-2 lg:grid-cols-4">
          @for (fact of facts; track fact.label) {
            <div class="sig-fact flex flex-col-reverse gap-2">
              <dt class="sig-eyebrow">{{ fact.label }}</dt>
              <dd class="font-display text-ink">{{ fact.value }}</dd>
            </div>
          }
        </dl>
      }
    </div>
  `,
})
export class SignatureIntro {
  protected readonly site = inject(SITE);
  protected readonly facts = siteFacts(this.site.content, this.site.trade);
}
