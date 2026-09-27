import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { HEX_COLOR } from '@vitrio/shared-types';
import { Seo } from '../core/seo';
import { SITE } from '../core/site';
import { SiteFooter } from './site-footer';
import { SiteHeader } from './site-header';

/** Couleur de repli si la couleur reçue n'est pas un `#RRGGBB` (jamais injectée telle quelle). */
const FALLBACK_COLOR = '#0b3b33';

/** Gabarit commun aux pages d'un site : couleur principale, en-tête, contenu, pied de page. */
@Component({
  selector: 'vs-site-shell',
  imports: [RouterOutlet, SiteHeader, SiteFooter],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-h-dvh flex-col', '[style.--site-primary]': 'color' },
  template: `
    <a
      href="#contenu"
      class="sr-only z-50 rounded-field bg-ink text-surface focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:px-4 focus:py-3"
      >Aller au contenu</a
    >
    <vs-site-header />
    <main id="contenu" class="flex-1">
      <router-outlet />
    </main>
    <vs-site-footer />
  `,
})
export class SiteShell {
  private readonly site = inject(SITE);
  protected readonly color = HEX_COLOR.test(this.site.primaryColor)
    ? this.site.primaryColor
    : FALLBACK_COLOR;

  constructor() {
    inject(Seo).addStructuredData();
  }
}
