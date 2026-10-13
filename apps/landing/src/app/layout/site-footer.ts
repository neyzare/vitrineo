import { ChangeDetectionStrategy, Component } from '@angular/core';
import { LANDING_CONTENT } from '../../landing.config';
import { Logo } from './logo';
import { NAV_LINKS, type NavLink } from './nav-links';

/** Pied de page (maquette Main). La colonne Ressources n'apparaît qu'avec des liens configurés. */
@Component({
  selector: 'vl-site-footer',
  imports: [Logo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'on-dark block bg-ink' },
  template: `
    <footer
      class="mx-auto flex w-full max-w-[1248px] flex-col gap-10 px-6 py-14 lg:flex-row lg:gap-[72px]"
    >
      <div class="flex flex-1 flex-col gap-3.5">
        <a href="/" class="w-fit"><vl-logo [dark]="true" /></a>
        <p class="max-w-[340px] text-sm leading-[1.6] text-neutral">
          Des sites vitrines clés en main pour les indépendants, entretenus pour vous, et le suivi
          de vos clients avec la formule Pro.
        </p>
      </div>
      @for (column of columns; track column.title) {
        <nav class="flex flex-col gap-2.5" [attr.aria-label]="column.title">
          <span class="text-sm font-semibold text-surface">{{ column.title }}</span>
          @for (link of column.links; track link.href) {
            <a
              class="py-2.5 text-sm text-neutral hover:text-surface lg:py-0.5"
              [href]="link.href"
              >{{ link.label }}</a
            >
          }
          @if (column.title === 'Légal') {
            <!-- Affiché par /site.js : rouvre le bandeau pour changer d'avis. -->
            <button
              type="button"
              data-consent-open
              hidden
              class="cursor-pointer py-2.5 text-left text-sm text-neutral hover:text-surface lg:py-0.5"
            >
              Gérer les cookies
            </button>
          }
        </nav>
      }
    </footer>
  `,
})
export class SiteFooter {
  protected readonly columns = footerColumns();
}

function footerColumns(): { title: string; links: NavLink[] }[] {
  const { links } = LANDING_CONTENT;
  // Ordre de la maquette : Fonctionnalités, Tarifs, Exemples, Métiers.
  const order = ['Fonctionnalités', 'Tarifs', 'Exemples', 'Métiers'];
  const product = NAV_LINKS.filter((link) => order.includes(link.label)).sort(
    (a, b) => order.indexOf(a.label) - order.indexOf(b.label),
  );
  const resources: NavLink[] = [
    ...(links.blog ? [{ label: 'Blog', href: links.blog }] : []),
    ...(links.localSeoGuide
      ? [{ label: 'Guide du référencement local', href: links.localSeoGuide }]
      : []),
    ...(links.helpCenter ? [{ label: 'Centre d’aide', href: links.helpCenter }] : []),
  ];
  return [
    { title: 'Produit', links: product },
    ...(resources.length ? [{ title: 'Ressources', links: resources }] : []),
    {
      title: 'Légal',
      links: [
        { label: 'Mentions légales', href: '/mentions-legales/' },
        { label: 'Confidentialité', href: '/confidentialite/' },
        { label: 'Conditions de vente', href: '/cgv/' },
      ],
    },
  ];
}
