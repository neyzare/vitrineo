import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { siteColor } from '@weboria/shared-types';
import { Seo } from '../core/seo';
import { SITE } from '../core/site';
import { isSignature } from '../signature/signature';
import { ConsentBanner } from './consent-banner';
import { SiteFooter } from './site-footer';
import { SiteHeader } from './site-header';

/** Gabarit commun aux pages d'un site : couleur, typographie, en-tête, contenu, pied de page. */
@Component({
  selector: 'vs-site-shell',
  imports: [RouterLink, RouterOutlet, SiteHeader, SiteFooter, ConsentBanner],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'flex min-h-dvh flex-col',
    '[style.--site-primary]': 'color',
    // Typographie choisie (styles.css) : seules les polices utilisées sont téléchargées.
    '[attr.data-font]': 'font',
    // Style du site (styles.css, maquette SiteStyles) : arrondis, fonds, bandeaux, titres.
    '[attr.data-style]': 'style',
    // Mise en page signature des styles Premium (blocs en plus, apparitions au défilement).
    '[attr.data-signature]': 'signature || null',
  },
  template: `
    <!-- Lien d'évitement : page courante (routerLink vide), jamais l'accueil via <base>. -->
    <a
      [routerLink]="[]"
      fragment="contenu"
      queryParamsHandling="preserve"
      class="sr-only z-50 rounded-field bg-ink text-surface focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:px-4 focus:py-3"
      >Aller au contenu</a
    >
    <vs-site-header />
    <main id="contenu" class="flex-1">
      <router-outlet />
    </main>
    <vs-site-footer />
    <vs-consent-banner />
  `,
})
export class SiteShell {
  private readonly site = inject(SITE);
  /** Couleur sous le texte blanc : validée et assez contrastée, sinon celle par défaut. */
  protected readonly color = siteColor(this.site.primaryColor);
  protected readonly font = this.site.font ?? 'MODERN';
  protected readonly style = this.site.style ?? 'MODERN';
  protected readonly signature = isSignature(this.site.style);

  constructor() {
    inject(Seo).addStructuredData();
  }
}
