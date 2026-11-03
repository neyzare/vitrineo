import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Button } from '@weboria/ui';
import { LandingLinks } from '../core/links';

/** Dernier appel à l'action (maquette Main) ; l'essai gratuit n'est annoncé que s'il existe. */
@Component({
  selector: 'vl-final-cta',
  imports: [Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'on-dark block bg-primary-dark' },
  template: `
    <section
      class="mx-auto flex w-full max-w-[1248px] flex-col items-center gap-5 px-6 py-16 text-center lg:py-20"
      aria-labelledby="cta-title"
    >
      <h2
        id="cta-title"
        class="font-display text-[34px] leading-[1.1] font-extrabold tracking-[-0.02em] text-surface lg:text-[50px]"
      >
        Votre site peut être en ligne ce soir.
      </h2>
      <p class="text-lg leading-[normal] text-cta-soft lg:text-[19px]">{{ subtitle }}</p>
      <a vtButton size="lg" variant="accent" [href]="links.signup">{{ links.ctaLabel }}</a>
    </section>
  `,
})
export class FinalCta {
  protected readonly links = inject(LandingLinks);
  protected readonly subtitle = this.links.content.trialDays
    ? `10 minutes pour le créer, ${this.links.content.trialDays} jours pour l’essayer gratuitement.`
    : '10 minutes pour le créer, en ligne dans la foulée.';
}
