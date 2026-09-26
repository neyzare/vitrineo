import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import {
  Button,
  Drawer,
  DrawerContent,
  Sidebar,
  type SidebarNavItem,
  type SiteOption,
  SiteSwitcher,
  TopBar,
} from '@vitrio/ui';
import { filter } from 'rxjs';
import { AuthStore } from '../core/auth/auth-store';

const NAV_ITEMS: readonly SidebarNavItem[] = [
  { label: 'Accueil', icon: 'lucideHouse', link: '/', exact: true },
  { label: 'Prospects', icon: 'lucideUsers', link: '/prospects' },
  { label: 'Visibilité', icon: 'lucideChartLine', link: '/visibilite' },
  { label: 'Mon site', icon: 'lucideGlobe', link: '/mon-site' },
  { label: 'Conseils IA', icon: 'lucideSparkles', link: '/conseils' },
  { label: 'Abonnement', icon: 'lucideCreditCard', link: '/abonnement' },
  { label: 'Paramètres', icon: 'lucideSettings', link: '/parametres' },
];

/**
 * Coquille de l'espace connecté : sidebar fixe sur grand écran, menu dans un panneau sur
 * mobile, sélecteur de site et déconnexion. La mise en page complète arrive avec l'accueil.
 */
@Component({
  selector: 'vt-shell',
  imports: [
    RouterOutlet,
    NgTemplateOutlet,
    NgIcon,
    Button,
    Drawer,
    DrawerContent,
    Sidebar,
    SiteSwitcher,
    TopBar,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-h-dvh bg-background' },
  template: `
    <ng-template #sidebarContent>
      <vt-sidebar
        class="min-h-0 flex-1"
        [items]="navItems"
        [userName]="userName()"
        [userEmail]="store.user()?.email"
      >
        @if (siteOptions().length) {
          <vt-site-switcher
            sidebarSite
            [sites]="siteOptions()"
            [value]="store.activeSite()?.id ?? null"
            (valueChange)="store.selectSite($event)"
          />
        }
        <button
          sidebarFooter
          vtButton
          variant="ghost"
          size="sm"
          class="justify-start"
          (click)="logout()"
        >
          Se déconnecter
        </button>
      </vt-sidebar>
    </ng-template>

    <div class="sticky top-0 hidden h-dvh border-r border-line lg:flex">
      <ng-container [ngTemplateOutlet]="sidebarContent" />
    </div>

    <vt-drawer title="Menu" side="left" width="256px" [padded]="false" [(open)]="menuOpen">
      <ng-template vtDrawerContent>
        <ng-container [ngTemplateOutlet]="sidebarContent" />
      </ng-template>
    </vt-drawer>

    <div class="flex min-w-0 flex-1 flex-col gap-[22px] px-4 pt-4 pb-12 sm:px-9 sm:pt-6">
      <vt-top-bar [menuExpanded]="menuOpen()" (menuClick)="menuOpen.set(true)">
        @if (siteUrl(); as url) {
          <a vtButton variant="secondary" size="sm" [href]="url" target="_blank" rel="noopener">
            <ng-icon name="lucideExternalLink" size="16" aria-hidden="true" />
            <span class="max-sm:sr-only">Voir mon site</span>
          </a>
        }
      </vt-top-bar>
      <router-outlet />
    </div>
  `,
})
export class Shell {
  protected readonly store = inject(AuthStore);
  private readonly router = inject(Router);

  protected readonly navItems = NAV_ITEMS;
  protected readonly menuOpen = signal(false);

  protected readonly userName = computed(() => {
    const user = this.store.user();
    return user ? `${user.firstName} ${user.lastName}`.trim() || user.email : undefined;
  });

  protected readonly siteOptions = computed<SiteOption[]>(() =>
    this.store.sites().map((site) => ({
      id: site.id,
      name: site.name,
      domain: site.primaryDomain,
      online: site.status === 'ACTIVE',
    })),
  );

  protected readonly siteUrl = computed(() => {
    const domain = this.store.activeSite()?.primaryDomain;
    return domain ? `https://${domain}` : null;
  });

  constructor() {
    // Referme le menu mobile après chaque navigation.
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.menuOpen.set(false));
  }

  protected async logout(): Promise<void> {
    try {
      await this.store.logout();
    } finally {
      // Même si l'API ne répond pas, la session est oubliée côté navigateur.
      await this.router.navigateByUrl('/connexion');
    }
  }
}
