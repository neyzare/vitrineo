import { EmailBanner } from './email-banner';
import { BillingBanner } from '../billing/billing-banner';
import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import { hasFeature, PLAN_LABELS } from '@weboria/shared-types';
import {
  Badge,
  BottomNav,
  Button,
  Drawer,
  DrawerContent,
  Sidebar,
  type SidebarNavItem,
  type SiteOption,
  SiteSwitcher,
  TopBar,
} from '@weboria/ui';
import { filter } from 'rxjs';
import { AuthStore } from '../core/auth/auth-store';
import { formatMonth } from '../core/format';
import { ShellChrome } from '../core/layout/shell-chrome';
import { SiteContext } from '../core/site/site-context';

/**
 * Coquille de l'espace connecté (maquettes App* et Mobile*) : sur grand écran, sidebar
 * (navigation avec badges, carte de formule, utilisateur) et barre du haut (recherche,
 * « Voir mon site », notifications) ; sur mobile, barre d'onglets en bas et menu complet
 * dans un panneau (« Plus »).
 */
@Component({
  selector: 'vt-shell',
  imports: [
    EmailBanner,
    RouterOutlet,
    RouterLink,
    NgTemplateOutlet,
    NgIcon,
    Badge,
    BottomNav,
    Button,
    Drawer,
    DrawerContent,
    Sidebar,
    SiteSwitcher,
    TopBar,
    BillingBanner,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-h-dvh bg-background' },
  template: `
    <ng-template #sidebarContent>
      <vt-sidebar
        class="min-h-0 flex-1"
        [items]="navItems()"
        [userName]="userName()"
        [userEmail]="store.user()?.email"
      >
        @if (siteOptions().length) {
          <vt-site-switcher
            sidebarSite
            [sites]="siteOptions()"
            [value]="site.siteId()"
            (valueChange)="store.selectSite($event)"
          />
        }
        @if (planCard(); as plan) {
          <a
            sidebarFooter
            routerLink="/abonnement"
            class="flex flex-col gap-1.5 rounded-card bg-ink p-4"
          >
            <span class="text-[13px] font-semibold text-surface">{{ plan.title }}</span>
            <span class="text-[13px] leading-[1.45] text-surface/80">{{ plan.text }}</span>
          </a>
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

    <div
      class="flex min-w-0 flex-1 flex-col gap-[22px] px-4 pt-5 pb-28 sm:px-9 lg:pt-6 lg:pb-12 [&>router-outlet]:hidden"
    >
      <div class="hidden lg:block">
        <vt-top-bar [showMenuButton]="false">
          @if (siteUrl(); as url) {
            <a vtButton variant="secondary" size="sm" [href]="url" target="_blank" rel="noopener">
              <ng-icon name="lucideExternalLink" size="16" aria-hidden="true" />
              Voir mon site
            </a>
          }
          <a
            vtButton
            variant="secondary"
            size="sm"
            routerLink="/prospects"
            [attr.aria-label]="notificationsLabel()"
          >
            <ng-icon name="lucideBell" size="16" aria-hidden="true" />
            @if (newLeads()) {
              <vt-badge tone="red" class="px-[7px] py-px" aria-hidden="true">{{
                newLeads()
              }}</vt-badge>
            }
          </a>
        </vt-top-bar>
      </div>
      @if (billingAlert(); as alert) {
        <vt-billing-banner [alert]="alert" />
      }
      @if (store.user(); as user) {
        @if (!user.emailVerified) {
          <vt-email-banner [email]="user.email" />
        }
      }
      <main id="contenu" class="contents">
        <router-outlet />
      </main>
    </div>

    @if (!chrome.bottomNavHidden()) {
      <vt-bottom-nav
        class="fixed inset-x-0 bottom-0 z-40 lg:hidden"
        [items]="bottomItems()"
        [moreExpanded]="menuOpen()"
        (more)="menuOpen.set(true)"
      />
    }
  `,
})
export class Shell {
  protected readonly store = inject(AuthStore);
  protected readonly site = inject(SiteContext);
  protected readonly chrome = inject(ShellChrome);
  private readonly router = inject(Router);

  protected readonly menuOpen = signal(false);

  /** Informations de la coquille ; en cas d'erreur (réseau, 500), la navigation reste utilisable sans badges. */
  private readonly layout = computed(() =>
    this.site.layout.hasValue() ? this.site.layout.value() : undefined,
  );
  protected readonly newLeads = computed(() => this.layout()?.newLeads ?? 0);
  protected readonly billingAlert = computed(() => this.layout()?.billingAlert ?? null);

  protected readonly navItems = computed<SidebarNavItem[]>(() => {
    const layout = this.layout();
    return [
      { label: 'Accueil', icon: 'lucideHouse', link: '/', exact: true },
      {
        label: 'Prospects',
        icon: 'lucideUsers',
        link: '/prospects',
        badge: layout?.newLeads,
        badgeLabel: 'nouveaux',
        locked: !!layout && !hasFeature(layout.plan, 'leads'),
      },
      { label: 'Visibilité', icon: 'lucideChartLine', link: '/visibilite' },
      { label: 'Mon site', icon: 'lucideGlobe', link: '/mon-site' },
      {
        label: 'Conseils IA',
        icon: 'lucideSparkles',
        link: '/conseils',
        badge: layout?.adviceTodo,
        badgeLabel: 'à faire',
        locked: !!layout && !hasFeature(layout.plan, 'advice'),
      },
      {
        label: 'Rendez-vous',
        icon: 'lucideCalendar',
        link: '/rendez-vous',
        locked: !!layout && !hasFeature(layout.plan, 'appointments'),
      },
      { label: 'Abonnement', icon: 'lucideCreditCard', link: '/abonnement' },
      { label: 'Paramètres', icon: 'lucideSettings', link: '/parametres' },
    ];
  });

  /** Onglets mobiles (maquette MobileAccueil) ; le reste est dans « Plus ». */
  protected readonly bottomItems = computed(() => this.navItems().slice(0, 4));

  protected readonly planCard = computed(() => {
    const layout = this.layout();
    if (!layout?.plan) return null;
    // Le rapport envoyé le 1er d'un mois porte sur le mois précédent.
    const [year, month] = layout.nextReportOn.split('-').map(Number) as [number, number];
    const reportMonth = new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 10);
    return {
      title: `Formule ${PLAN_LABELS[layout.plan]}`,
      // Rapport mensuel : seulement avec les conseils IA (formule Pro et plus).
      text: hasFeature(layout.plan, 'advice')
        ? `Votre rapport de ${formatMonth(reportMonth)} arrive le 1er ${formatMonth(layout.nextReportOn)}.`
        : 'Passez à Pro pour le suivi des prospects et le rapport mensuel.',
    };
  });

  protected readonly notificationsLabel = computed(() => {
    const count = this.newLeads();
    return count ? `Notifications, ${count} non lues` : 'Notifications';
  });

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

  protected readonly siteUrl = this.site.siteUrl;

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
