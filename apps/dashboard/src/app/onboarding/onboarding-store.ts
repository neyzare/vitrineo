import { HttpErrorResponse } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import type { OnboardingAnswerKey, OnboardingAnswers } from '@weboria/site-schema';
import { AuthStore } from '../core/auth/auth-store';
import { forgetPendingModel, pendingModel } from './pending-model';
import { type GenerationState, OnboardingApi, type OnboardingState } from './onboarding-api';

/** Chemins des étapes, dans l'ordre (`step` = index + 1). */
export const ONBOARDING_PATHS = ['metier', 'activite', 'style', 'domaine', 'formule'] as const;
export type OnboardingPath = (typeof ONBOARDING_PATHS)[number];

/** Étapes affichées dans l'en-tête (maquettes Onb1 à Onb5). */
export const ONBOARDING_STEP_LABELS = ['Métier', 'Activité', 'Style', 'Domaine', 'Formule'];

/** Chemin de l'étape `step` (1 à 5 ; au-delà, la dernière). */
export function stepPath(step: number): OnboardingPath {
  return ONBOARDING_PATHS[Math.min(Math.max(step, 1), ONBOARDING_PATHS.length) - 1] ?? 'metier';
}

/** Intervalle d'interrogation de la rédaction en cours. */
const POLL_INTERVAL_MS = 1_500;

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

/**
 * État de l'inscription : réponses enregistrées côté serveur à chaque étape (reprise possible
 * depuis n'importe quel appareil), suivi de la rédaction par l'IA, mise en ligne.
 */
@Injectable({ providedIn: 'root' })
export class OnboardingStore {
  private readonly api = inject(OnboardingApi);
  private readonly auth = inject(AuthStore);

  readonly state = signal<OnboardingState | null>(null);
  readonly saveStatus = signal<SaveStatus>('idle');
  readonly generation = signal<GenerationState | null>(null);
  /** Site mis en ligne à la fin de l'assistant (écran Succès). */
  readonly launchedSiteId = signal<string | null>(null);

  readonly siteId = computed(() => this.state()?.siteId ?? null);
  readonly answers = computed<OnboardingAnswers>(() => this.state()?.answers ?? {});
  readonly generating = computed(() => {
    const status = this.generation()?.generation?.status;
    return status === 'QUEUED' || status === 'RUNNING';
  });

  private pollTimer: ReturnType<typeof setTimeout> | null = null;

  /** Inscription en cours de l'utilisateur, ou `null` s'il n'en a pas commencé. */
  async load(): Promise<OnboardingState | null> {
    const site = this.auth.onboardingSite();
    if (!site) {
      this.state.set(null);
      return null;
    }
    const current = this.state();
    if (current?.siteId === site.id) return current;
    const loaded = await this.api.get(site.id);
    this.state.set(loaded);
    this.generation.set(null);
    await this.applyPendingModel();
    return this.state();
  }

  /**
   * Modèle choisi sur la landing : enregistré côté serveur (reprise depuis un autre appareil).
   * Un nouveau choix remplace l'ancien, mais seulement tant que le style n'est pas choisi : au
   * delà, la mise en page changerait sans que le client le voie. Ne bloque jamais
   * l'inscription : en cas d'échec, le choix reste en attente pour le prochain chargement.
   */
  private async applyPendingModel(): Promise<void> {
    const model = pendingModel();
    const state = this.state();
    if (!model || !state) return;
    if (state.answers.style || state.answers.model?.model === model) {
      forgetPendingModel();
      return;
    }
    try {
      await this.save('model', { model });
      forgetPendingModel();
    } catch {
      // Réseau ou inscription déjà lancée : rien à bloquer, nouvel essai au prochain chargement.
    }
  }

  /** Étape Métier : crée le site (ou reprend celui en cours). */
  async start(trade: NonNullable<OnboardingAnswers['trade']>): Promise<void> {
    // Nouveau site (ou reprise) : rien de l'inscription précédente ne doit rester affiché.
    if (!this.auth.onboardingSite()) this.reset();
    this.saveStatus.set('saving');
    try {
      this.state.set(await this.api.start(trade));
      this.saveStatus.set('saved');
      await this.applyPendingModel();
      // Le site en création apparaît dans la session : la reprise se fait depuis n'importe où.
      await this.auth.refresh();
    } catch (error) {
      this.saveStatus.set('error');
      throw error;
    }
  }

  async save<K extends OnboardingAnswerKey>(
    key: K,
    value: NonNullable<OnboardingAnswers[K]>,
  ): Promise<void> {
    const siteId = this.siteId();
    if (!siteId) throw new Error('Inscription non commencée.');
    this.saveStatus.set('saving');
    try {
      this.state.set(await this.api.save(siteId, key, value));
      this.saveStatus.set('saved');
    } catch (error) {
      this.saveStatus.set('error');
      throw error;
    }
  }

  // --- Rédaction par l'IA -------------------------------------------------------

  async refreshGeneration(): Promise<void> {
    const siteId = this.siteId();
    if (!siteId) return;
    this.setGeneration(await this.api.generation(siteId));
  }

  async requestGeneration(): Promise<void> {
    const siteId = this.siteId();
    if (!siteId) return;
    this.setGeneration(await this.api.requestGeneration(siteId));
  }

  /** Oublie l'inscription affichée (autre compte, nouveau site). */
  reset(): void {
    this.stopPolling();
    this.state.set(null);
    this.generation.set(null);
    this.launchedSiteId.set(null);
    this.saveStatus.set('idle');
  }

  stopPolling(): void {
    if (this.pollTimer) clearTimeout(this.pollTimer);
    this.pollTimer = null;
  }

  private setGeneration(value: GenerationState): void {
    this.generation.set(value);
    this.stopPolling();
    if (this.generating()) {
      this.pollTimer = setTimeout(() => {
        this.refreshGeneration().catch((error: unknown) => {
          // Coupure réseau passagère : nouvel essai ; refus (4xx) : on s'arrête.
          if (!(error instanceof HttpErrorResponse && error.status >= 400 && error.status < 500)) {
            this.setGeneration(value);
          }
        });
      }, POLL_INTERVAL_MS);
    }
  }

  // --- Mise en ligne ---------------------------------------------------------------

  async launch(): Promise<void> {
    const siteId = this.siteId();
    if (!siteId) throw new Error('Inscription non commencée.');
    this.state.set(await this.api.launch(siteId));
    this.launchedSiteId.set(siteId);
    await this.auth.refresh();
    this.auth.selectSite(siteId);
  }

  /** Page de paiement Stripe Checkout de l'abonnement choisi. */
  checkout(): Promise<{ url: string }> {
    const siteId = this.siteId();
    if (!siteId) throw new Error('Inscription non commencée.');
    return this.api.checkout(siteId);
  }

  /**
   * Relit l'inscription (retour du paiement : mise en ligne faite par le serveur). `siteId`
   * vient du retour de Stripe : après le rechargement de la page, le site peut déjà être en
   * ligne, donc absent de `onboardingSite`.
   */
  async refresh(
    siteId = this.siteId() ?? this.auth.onboardingSite()?.id,
  ): Promise<OnboardingState | null> {
    if (!siteId) return null;
    const state = await this.api.get(siteId);
    this.state.set(state);
    if (state.status === 'ACTIVE') {
      this.launchedSiteId.set(siteId);
      await this.auth.refresh();
      this.auth.selectSite(siteId);
    }
    return state;
  }

  slugAvailability(slug: string) {
    return this.api.slugAvailability(slug);
  }

  lookupSiret(siret: string) {
    return this.api.lookupSiret(siret);
  }

  checklist(siteId: string) {
    return this.api.checklist(siteId);
  }
}
