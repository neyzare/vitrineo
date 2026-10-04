import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { SiteFooter } from './site-footer';
import { SiteHeader } from './site-header';

/** Cadre commun des pages : en-tête, contenu, pied de page. */
@Component({
  selector: 'vl-landing-shell',
  imports: [RouterOutlet, SiteFooter, SiteHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-h-dvh flex-col' },
  template: `
    <vl-site-header />
    <main id="contenu" class="flex flex-1 flex-col">
      <router-outlet />
    </main>
    <vl-site-footer />
  `,
})
export class LandingShell {}
