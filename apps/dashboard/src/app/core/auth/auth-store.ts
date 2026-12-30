import { HttpErrorResponse } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import type { LoginRequest, MeResponse, SignupRequest, SiteSummary } from '@weboria/shared-types';
import { firstValueFrom } from 'rxjs';
import { forgetPendingModel } from '../../onboarding/pending-model';
import { AuthApi } from './auth-api';

const ACTIVE_SITE_KEY = 'weboria.activeSite';

/**
 * État de connexion du dashboard : utilisateur, sites accessibles et site actif. Le site
 * actif mémorisé (localStorage) est toujours revalidé contre la liste renvoyée par l'API.
 */
@Injectable({ providedIn: 'root' })
export class AuthStore {
  private readonly api = inject(AuthApi);
  private readonly me = signal<MeResponse | null>(null);
  private readonly storedSiteId = signal<string | null>(readStoredSite());
  /** Réponse de l'API déjà connue : évite de redemander `/auth/me` d'un guard à l'autre. */
  private known: 'authenticated' | 'anonymous' | null = null;
  private loading: Promise<boolean> | null = null;

  readonly user = computed(() => this.me()?.user ?? null);
  /** Sites créés (en ligne, suspendus) : ceux du tableau de bord. */
  readonly sites = computed<readonly SiteSummary[]>(() =>
    (this.me()?.sites ?? []).filter((site) => site.status !== 'ONBOARDING'),
  );
  /** Site en cours de création (inscription pas terminée), un seul à la fois. */
  readonly onboardingSite = computed<SiteSummary | null>(
    () => this.me()?.sites.find((site) => site.status === 'ONBOARDING') ?? null,
  );
  readonly isAuthenticated = computed(() => this.me() !== null);
  readonly activeSite = computed<SiteSummary | null>(
    () => this.sites().find((site) => site.id === this.storedSiteId()) ?? this.sites()[0] ?? null,
  );

  /** Charge la session une seule fois (guards). `false` si l'utilisateur n'est pas connecté. */
  ensureLoaded(): Promise<boolean> {
    if (this.known) return Promise.resolve(this.known === 'authenticated');
    this.loading ??= this.reload().finally(() => (this.loading = null));
    return this.loading;
  }

  async login(body: LoginRequest): Promise<void> {
    await firstValueFrom(this.api.login(body));
    await this.reload();
  }

  async signup(body: SignupRequest): Promise<void> {
    await firstValueFrom(this.api.signup(body));
    // Pas de session avant la confirmation de l'adresse ; l'API a fermé la précédente.
    this.clear();
  }

  async logout(): Promise<void> {
    // Modèle de la landing en attente : jamais transmis au compte suivant de ce navigateur.
    forgetPendingModel();
    try {
      await firstValueFrom(this.api.logout());
    } finally {
      this.clear();
    }
  }

  /** Relit l'utilisateur et ses sites (site créé ou mis en ligne par l'onboarding). */
  async refresh(): Promise<void> {
    await this.reload();
  }

  selectSite(siteId: string | null): void {
    if (!siteId || !this.sites().some((site) => site.id === siteId)) return;
    this.storedSiteId.set(siteId);
    writeStoredSite(siteId);
  }

  /** Oublie la session côté navigateur (401, déconnexion). */
  clear(): void {
    this.me.set(null);
    this.known = 'anonymous';
  }

  private async reload(): Promise<boolean> {
    try {
      this.me.set(await firstValueFrom(this.api.me()));
      this.known = 'authenticated';
      return true;
    } catch (error) {
      // Erreur temporaire (réseau, API redémarrée) : la session connue est gardée et sera
      // redemandée. Seul un 401 déconnecte.
      if (!(error instanceof HttpErrorResponse) || error.status !== 401) {
        return this.me() !== null;
      }
      this.me.set(null);
      this.known = 'anonymous';
      return false;
    }
  }
}

function readStoredSite(): string | null {
  try {
    return localStorage.getItem(ACTIVE_SITE_KEY);
  } catch {
    return null;
  }
}

function writeStoredSite(siteId: string): void {
  try {
    localStorage.setItem(ACTIVE_SITE_KEY, siteId);
  } catch {
    // Stockage indisponible (navigation privée) : le choix vaut pour la session en cours.
  }
}
