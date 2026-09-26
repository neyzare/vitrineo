import { booleanAttribute, ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import { Avatar } from '../avatar/avatar';
import { Badge } from '../badge/badge';
import type { VitrioIconName } from '../core/icons';

export interface SidebarNavItem {
  label: string;
  /** Nom d'une icône de VITRIO_ICONS. */
  icon: VitrioIconName;
  link: string;
  /** Compteur affiché en rouge (demandes en attente, conseils…). */
  badge?: number;
  /** Fin de phrase lue après le compteur (« en attente », « à lire »…). */
  badgeLabel?: string;
  /** Actif seulement sur l'URL exacte (utile pour l'accueil). */
  exact?: boolean;
}

/**
 * Liste de liens de navigation : icône, libellé, compteur ; le lien actif est surligné
 * et porte `aria-current="page"`.
 */
@Component({
  selector: 'vt-nav-list',
  imports: [RouterLink, RouterLinkActive, NgIcon, Badge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <nav class="flex flex-col gap-0.5" [attr.aria-label]="label()">
      @for (item of items(); track item.link) {
        <a
          class="flex min-h-10 items-center gap-2.5 rounded-nav px-2.5 py-[9px] text-sm font-medium text-ink-2 transition-colors hover:bg-hover hover:text-ink aria-[current=page]:bg-primary-soft aria-[current=page]:font-semibold aria-[current=page]:text-primary-dark max-lg:min-h-11"
          [routerLink]="item.link"
          routerLinkActive
          [routerLinkActiveOptions]="{ exact: item.exact ?? false }"
          ariaCurrentWhenActive="page"
        >
          <ng-icon [name]="item.icon" size="18" aria-hidden="true" />
          <span class="flex-1">{{ item.label }}</span>
          @if (item.badge) {
            <vt-badge tone="red"
              >{{ item.badge
              }}<span class="sr-only"> {{ item.badgeLabel ?? 'en attente' }}</span></vt-badge
            >
          }
        </a>
      }
    </nav>
  `,
})
export class NavList {
  readonly items = input.required<readonly SidebarNavItem[]>();
  readonly label = input.required<string>();
}

/**
 * Navigation latérale du dashboard (maquettes App*) : logo, site courant, liens,
 * encart de formule projeté (`[sidebarFooter]`) et utilisateur. Sur mobile, la placer
 * dans un Drawer.
 */
@Component({
  selector: 'vt-sidebar',
  imports: [NavList, Avatar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class:
      'flex h-full w-64 shrink-0 flex-col justify-between gap-6 overflow-y-auto border-r border-line bg-surface px-4 py-6',
  },
  template: `
    <div class="flex flex-col gap-6">
      <span class="flex items-center gap-2.5">
        <span
          class="flex size-8 items-center justify-center rounded-nav bg-primary font-display text-lg font-extrabold text-surface"
          aria-hidden="true"
          >V</span
        >
        <span class="font-display text-xl font-bold tracking-[-0.02em] text-ink">Vitrio</span>
      </span>

      @if (siteName()) {
        <div class="flex items-center gap-2.5 rounded-tile bg-panel p-3">
          <vt-avatar [name]="siteName()!" color="bg-avatar-amber" />
          <span class="flex min-w-0 flex-1 flex-col gap-0.5">
            <span class="truncate text-[13px] font-semibold text-ink">{{ siteName() }}</span>
            @if (siteDomain()) {
              <span class="flex items-center gap-1.5 text-xs text-faint">
                <span
                  class="size-[7px] shrink-0 rounded-full"
                  [class.bg-success]="siteOnline()"
                  [class.bg-status-lost]="!siteOnline()"
                ></span>
                <span class="truncate">{{ siteDomain() }}</span>
                <span class="sr-only">{{ siteOnline() ? '(en ligne)' : '(hors ligne)' }}</span>
              </span>
            }
          </span>
        </div>
      }

      <vt-nav-list [items]="items()" [label]="navLabel()" />
    </div>

    <div class="flex flex-col gap-3.5">
      <ng-content select="[sidebarFooter]" />
      @if (userName()) {
        <div class="flex items-center gap-2.5 p-1">
          <vt-avatar [name]="userName()!" color="bg-ink-2" />
          <span class="flex min-w-0 flex-col gap-px">
            <span class="truncate text-[13px] font-semibold text-ink">{{ userName() }}</span>
            @if (userEmail()) {
              <span class="truncate text-xs text-faint">{{ userEmail() }}</span>
            }
          </span>
        </div>
      }
    </div>
  `,
})
export class Sidebar {
  readonly items = input.required<readonly SidebarNavItem[]>();
  readonly navLabel = input('Navigation principale');
  readonly siteName = input<string>();
  readonly siteDomain = input<string>();
  readonly siteOnline = input(true, { transform: booleanAttribute });
  readonly userName = input<string>();
  readonly userEmail = input<string>();
}
