import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Button, PageHeader } from '@vitrio/ui';
import { SiteContext } from '../core/site/site-context';
import { AccessTab } from './access-tab';
import { CompanyTab } from './company-tab';
import { DataTab } from './data-tab';
import { NotificationsTab } from './notifications-tab';
import { SettingsState } from './settings-state';

export const SETTINGS_TABS = [
  { path: 'entreprise', label: 'Entreprise', ownerOnly: false },
  { path: 'notifications', label: 'Notifications', ownerOnly: true },
  { path: 'donnees', label: 'Données et RGPD', ownerOnly: true },
  { path: 'acces', label: 'Accès', ownerOnly: true },
] as const;

export type SettingsTab = (typeof SETTINGS_TABS)[number]['path'];

/**
 * Écran Paramètres (maquette AppParametres), un onglet par adresse (`/parametres/donnees`,
 * lien des e-mails d'export). Un collaborateur n'a que l'onglet Entreprise (son profil).
 */
@Component({
  selector: 'vt-settings-page',
  imports: [RouterLink, Button, PageHeader, AccessTab, CompanyTab, DataTab, NotificationsTab],
  providers: [SettingsState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-[22px]' },
  template: `
    <vt-page-header title="Paramètres" subtitle="Notifications, données et accès à votre espace." />

    <nav class="-mx-1 flex gap-1 overflow-x-auto px-1" aria-label="Sections des paramètres">
      @for (item of tabs(); track item.path) {
        <a
          vtButton
          size="sm"
          [variant]="item.path === current() ? 'dark' : 'ghost'"
          [routerLink]="['/parametres', item.path]"
          [attr.aria-current]="item.path === current() ? 'page' : null"
        >
          {{ item.label }}
        </a>
      }
    </nav>

    <div aria-live="polite" class="contents">
      @if (state.error()) {
        <p
          class="rounded-field bg-danger-soft px-3.5 py-2.5 text-[13px] font-medium text-danger-ink"
        >
          {{ state.error() }}
        </p>
      }
      @if (state.notice()) {
        <p class="sr-only">{{ state.notice() }}</p>
      }
    </div>

    @if (state.loadError() && current() !== 'entreprise' && current() !== 'acces') {
      <p class="rounded-card border border-line bg-surface px-4 py-3 text-sm text-ink-2">
        {{ state.loadError() }}
      </p>
    }

    @switch (current()) {
      @case ('entreprise') {
        <vt-company-tab />
      }
      @case ('notifications') {
        <vt-notifications-tab />
      }
      @case ('donnees') {
        <vt-data-tab />
      }
      @case ('acces') {
        <vt-access-tab />
      }
    }
  `,
})
export class SettingsPage {
  protected readonly state = inject(SettingsState);
  private readonly site = inject(SiteContext);

  /** Onglet demandé par l'adresse (`:tab`). */
  readonly tab = input<string>();

  private readonly isOwner = computed(() => this.site.site()?.role === 'OWNER');
  protected readonly tabs = computed(() =>
    SETTINGS_TABS.filter((item) => this.isOwner() || !item.ownerOnly),
  );
  protected readonly current = computed<SettingsTab>(() => {
    const allowed = this.tabs();
    return (
      allowed.find((item) => item.path === this.tab())?.path ??
      (this.isOwner() ? 'notifications' : 'entreprise')
    );
  });

  constructor() {
    // Réglages du site actif (propriétaire seulement), rechargés au changement de site.
    effect(() => {
      if (this.site.siteId() && this.isOwner()) void this.state.load();
    });
  }
}
