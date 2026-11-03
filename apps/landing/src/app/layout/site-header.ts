import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { NgIcon } from '@ng-icons/core';
import { Button } from '@weboria/ui';
import { LandingLinks } from '../core/links';
import { Logo } from './logo';
import { NAV_LINKS } from './nav-links';

/**
 * En-tête (maquette Main) : logo, ancres de la page, connexion et inscription. Sous 1024 px,
 * les ancres passent dans un menu `<details>` : aucun JavaScript nécessaire.
 */
@Component({
  selector: 'vl-site-header',
  imports: [NgIcon, Button, Logo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block bg-surface' },
  template: `
    <a
      href="#contenu"
      class="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-field focus:bg-surface focus:px-4 focus:py-2 focus:text-sm focus:font-semibold"
      >Aller au contenu</a
    >
    <header class="relative mx-auto flex w-full max-w-[1248px] items-center gap-8 px-6 py-5">
      <a href="/"><vl-logo /></a>
      <nav class="hidden flex-1 justify-center gap-8 lg:flex" aria-label="Navigation principale">
        @for (link of nav; track link.href) {
          <a
            class="text-[15px] leading-[normal] font-medium text-ink-2 hover:text-ink"
            [href]="link.href"
            >{{ link.label }}</a
          >
        }
      </nav>
      <div class="ml-auto flex items-center gap-8 lg:ml-0">
        <a
          class="hidden text-[15px] font-semibold text-ink hover:text-primary-dark sm:inline"
          [href]="links.login"
          >Se connecter</a
        >
        <a vtButton [href]="links.signup">Créer mon site</a>
        <details class="group lg:hidden">
          <summary
            class="flex size-11 cursor-pointer items-center justify-center rounded-field border border-field-border bg-surface text-ink"
            aria-label="Menu"
          >
            <span class="flex group-open:hidden"><ng-icon name="lucideMenu" size="20" /></span>
            <span class="hidden group-open:flex"><ng-icon name="lucideX" size="20" /></span>
          </summary>
          <nav
            class="absolute inset-x-4 top-full z-40 flex flex-col gap-1 rounded-card border border-line bg-surface p-3 shadow-overlay"
            aria-label="Navigation principale"
          >
            @for (link of nav; track link.href) {
              <a
                class="rounded-field px-3 py-3 text-base font-medium text-ink-2 hover:bg-hover"
                [href]="link.href"
                >{{ link.label }}</a
              >
            }
            <a
              class="rounded-field px-3 py-3 text-base font-semibold text-ink hover:bg-hover"
              [href]="links.login"
              >Se connecter</a
            >
          </nav>
        </details>
      </div>
    </header>
  `,
})
export class SiteHeader {
  protected readonly links = inject(LandingLinks);
  protected readonly nav = NAV_LINKS;
}
