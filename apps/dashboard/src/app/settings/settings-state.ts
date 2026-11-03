import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import type {
  NotificationPreferences,
  SiteSettingsResponse,
  UpdateSiteSettingsRequest,
} from '@weboria/shared-types';
import { apiErrorMessage } from '../core/http-errors';
import { SiteContext } from '../core/site/site-context';
import { SettingsApi } from './settings-api';

/** Intervalle de relecture tant qu'un export est en préparation. */
const EXPORT_POLL_MS = 5_000;

/**
 * État de l'écran Paramètres, partagé par ses onglets (fourni par la page) : réglages du site,
 * enregistrement immédiat de chaque changement (optimiste, annulé si l'API refuse) et suivi
 * de l'export en préparation.
 */
@Injectable()
export class SettingsState {
  private readonly api = inject(SettingsApi);
  private readonly site = inject(SiteContext);
  private pollTimer: ReturnType<typeof setTimeout> | null = null;

  readonly settings = signal<SiteSettingsResponse | null>(null);
  readonly loadError = signal<string | null>(null);
  readonly error = signal<string | null>(null);
  /** Annonce discrète après un enregistrement (zone `aria-live`). */
  readonly notice = signal<string | null>(null);
  readonly exporting = signal(false);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stopPolling());
  }

  async load(): Promise<void> {
    const siteId = this.site.siteId();
    if (!siteId) return;
    this.loadError.set(null);
    try {
      this.apply(await this.api.get(siteId));
    } catch (error) {
      this.loadError.set(apiErrorMessage(error, 'Impossible de charger vos paramètres.'));
    }
  }

  setPreference<K extends keyof NotificationPreferences>(
    key: K,
    value: NotificationPreferences[K],
  ): Promise<void> {
    return this.save({ notifications: { [key]: value } });
  }

  setRetention(months: number): Promise<void> {
    return this.save({ leadRetentionMonths: months });
  }

  async requestExport(): Promise<void> {
    const siteId = this.site.siteId();
    if (!siteId || this.exporting()) return;
    this.exporting.set(true);
    this.error.set(null);
    try {
      const created = await this.api.requestExport(siteId);
      this.settings.update((current) => (current ? { ...current, lastExport: created } : current));
      this.schedulePoll();
    } catch (error) {
      this.error.set(apiErrorMessage(error, 'L’export n’a pas pu être lancé. Réessayez.'));
    } finally {
      this.exporting.set(false);
    }
  }

  private async save(patch: UpdateSiteSettingsRequest): Promise<void> {
    const siteId = this.site.siteId();
    const before = this.settings();
    if (!siteId || !before) return;
    this.error.set(null);
    this.notice.set(null);
    this.settings.set({
      ...before,
      leadRetentionMonths: patch.leadRetentionMonths ?? before.leadRetentionMonths,
      notifications: { ...before.notifications, ...patch.notifications },
    });
    try {
      this.apply(await this.api.update(siteId, patch));
      this.notice.set('Modification enregistrée.');
    } catch (error) {
      this.settings.set(before);
      this.error.set(apiErrorMessage(error, 'Modification impossible. Réessayez.'));
    }
  }

  private apply(settings: SiteSettingsResponse): void {
    this.settings.set(settings);
    if (settings.lastExport?.status === 'PENDING') this.schedulePoll();
    else this.stopPolling();
  }

  private schedulePoll(): void {
    if (this.pollTimer) return;
    this.pollTimer = setTimeout(() => {
      this.pollTimer = null;
      void this.load();
    }, EXPORT_POLL_MS);
  }

  private stopPolling(): void {
    if (this.pollTimer) clearTimeout(this.pollTimer);
    this.pollTimer = null;
  }
}
