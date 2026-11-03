import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import {
  contentIssues,
  draftChanges,
  type Section,
  type SiteContent,
  type SiteDraft,
} from '@weboria/site-schema';
import { SITE_EDITOR_ERRORS, type SiteEditorResponse, type SiteStyle } from '@weboria/shared-types';
import { firstValueFrom } from 'rxjs';
import { apiErrorMessage } from '../core/http-errors';
import { SiteEditorApi } from './site-editor-api';

/** Délai sans frappe avant l'enregistrement automatique. */
const AUTOSAVE_DELAY_MS = 800;

export type SaveState =
  /** Rien à enregistrer. */
  | 'saved'
  /** Modifications en attente du délai d'enregistrement. */
  | 'pending'
  | 'saving'
  /** Champs invalides : rien n'est enregistré tant qu'ils ne sont pas corrigés. */
  | 'invalid'
  | 'error'
  /** Brouillon modifié ailleurs (autre onglet) : recharger. */
  | 'conflict';

export interface EditorDraftState extends SiteDraft {
  style: SiteStyle;
}

/**
 * État de l'éditeur « Mon site » (un par écran) : brouillon local, enregistrement automatique
 * (un seul envoi à la fois, le dernier état gagne), validation par le schéma partagé,
 * modifications non publiées, publication et restauration.
 */
@Injectable()
export class SiteEditorStore {
  private readonly http = inject(HttpClient);
  private readonly api = inject(SiteEditorApi);

  readonly siteId = signal<string | null>(null);
  readonly server = signal<SiteEditorResponse<SiteContent> | null>(null);
  readonly loadError = signal<string | null>(null);
  readonly draft = signal<EditorDraftState | null>(null);
  readonly revision = signal(0);
  readonly saveState = signal<SaveState>('saved');
  readonly saveError = signal<string | null>(null);
  readonly lastSavedAt = signal<Date | null>(null);
  readonly publishing = signal(false);
  /** Incrémenté à chaque enregistrement réussi : l'aperçu se recharge. */
  readonly savedCount = signal(0);

  /** Erreurs par chemin de champ (`sections.1.title`), calculées par le schéma partagé. */
  readonly issues = computed(() => {
    const draft = this.draft();
    return draft ? contentIssues(draft.content) : {};
  });
  readonly valid = computed(() => Object.keys(this.issues()).length === 0);

  readonly published = computed(() => this.server()?.published ?? null);
  /** Modifications du brouillon par rapport à la version en ligne (libellés). */
  readonly changes = computed(() => {
    const draft = this.draft();
    if (!draft) return [];
    const published = this.published();
    return draftChanges(published, draft);
  });
  readonly canPublish = computed(
    () =>
      this.changes().length > 0 &&
      this.valid() &&
      !this.publishing() &&
      this.saveState() !== 'conflict',
  );

  private timer: ReturnType<typeof setTimeout> | null = null;
  private inFlight: Promise<void> | null = null;
  /** Une modification est arrivée pendant un envoi : renvoyer ensuite. */
  private dirtyDuringSave = false;
  /** Restauration en cours : le brouillon est abandonné, plus aucun enregistrement. */
  private restoring = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.clearTimer());
  }

  async load(siteId: string): Promise<void> {
    this.clearTimer();
    this.siteId.set(siteId);
    this.server.set(null);
    this.draft.set(null);
    this.loadError.set(null);
    this.saveState.set('saved');
    this.saveError.set(null);
    try {
      const response = await firstValueFrom(
        this.http.get<SiteEditorResponse<SiteContent>>(`/api/sites/${siteId}/content`),
      );
      if (this.siteId() !== siteId) return;
      this.server.set(response);
      this.draft.set({
        content: response.draft.content,
        primaryColor: response.draft.primaryColor,
        style: response.draft.style,
      });
      this.revision.set(response.draft.revision);
      this.lastSavedAt.set(response.draft.updatedAt ? new Date(response.draft.updatedAt) : null);
    } catch (error) {
      if (this.siteId() !== siteId) return;
      this.loadError.set(
        error instanceof HttpErrorResponse && error.status === 404
          ? 'Le contenu de votre site n’est pas encore créé.'
          : apiErrorMessage(error, 'Impossible de charger votre site. Réessayez.'),
      );
    }
  }

  // --- Modifications -------------------------------------------------------

  update(change: (draft: EditorDraftState) => EditorDraftState): void {
    const draft = this.draft();
    if (!draft || this.saveState() === 'conflict') return;
    this.draft.set(change(draft));
    this.schedule();
  }

  updateContent(change: (content: SiteContent) => SiteContent): void {
    this.update((draft) => ({ ...draft, content: change(draft.content) }));
  }

  updateSection(id: string, change: (section: Section) => Section): void {
    this.updateContent((content) => ({
      ...content,
      sections: content.sections.map((section) => (section.id === id ? change(section) : section)),
    }));
  }

  moveSection(from: number, to: number): void {
    this.updateContent((content) => {
      if (to < 0 || to >= content.sections.length || from === to) return content;
      const sections = [...content.sections];
      const [moved] = sections.splice(from, 1);
      if (moved) sections.splice(to, 0, moved);
      return { ...content, sections };
    });
  }

  // --- Enregistrement ------------------------------------------------------

  /** Enregistre tout de suite ce qui attend (avant de publier ou de quitter l'écran). */
  async flush(): Promise<boolean> {
    this.clearTimer();
    if (this.inFlight) await this.inFlight;
    if (this.saveState() === 'pending' || this.saveState() === 'error') await this.save();
    return this.saveState() === 'saved';
  }

  /** Rien de perdu en quittant l'écran. */
  readonly hasUnsavedChanges = computed(() => this.saveState() !== 'saved');

  private schedule(): void {
    this.clearTimer();
    if (this.inFlight) this.dirtyDuringSave = true;
    if (!this.valid()) {
      this.saveState.set('invalid');
      return;
    }
    this.saveState.set('pending');
    this.timer = setTimeout(() => void this.save(), AUTOSAVE_DELAY_MS);
  }

  private async save(): Promise<void> {
    this.clearTimer();
    if (this.restoring) return;
    if (this.inFlight) {
      this.dirtyDuringSave = true;
      return this.inFlight;
    }
    const siteId = this.siteId();
    const draft = this.draft();
    if (!siteId || !draft || !this.valid()) return;
    this.saveState.set('saving');
    this.dirtyDuringSave = false;
    this.inFlight = (async () => {
      try {
        const saved = await this.api.saveDraft(siteId, { ...draft, revision: this.revision() });
        if (this.siteId() !== siteId) return;
        this.revision.set(saved.revision);
        this.lastSavedAt.set(new Date(saved.updatedAt));
        this.savedCount.update((count) => count + 1);
        this.saveError.set(null);
        this.saveState.set(this.dirtyDuringSave ? 'pending' : 'saved');
      } catch (error) {
        if (this.siteId() !== siteId) return;
        if (isConflict(error)) {
          this.saveState.set('conflict');
        } else {
          this.saveState.set('error');
        }
        this.saveError.set(apiErrorMessage(error, 'Enregistrement impossible. Réessayez.'));
      } finally {
        this.inFlight = null;
      }
    })();
    await this.inFlight;
    if (!this.restoring && this.saveState() === 'pending' && this.dirtyDuringSave) {
      this.dirtyDuringSave = false;
      await this.save();
    }
  }

  // --- Publication ---------------------------------------------------------

  /** Enregistre puis publie. Renvoie un message d'erreur, ou `null` en cas de succès. */
  async publish(): Promise<string | null> {
    const siteId = this.siteId();
    if (!siteId || !this.canPublish()) return null;
    this.publishing.set(true);
    try {
      if (!(await this.flush())) {
        return this.saveError() ?? 'Enregistrez vos modifications avant de publier.';
      }
      await this.api.publish(siteId, this.revision());
      await this.reloadAfterPublish(siteId);
      return null;
    } catch (error) {
      if (isConflict(error, SITE_EDITOR_ERRORS.staleDraft)) this.saveState.set('conflict');
      return apiErrorMessage(error, 'La publication a échoué. Réessayez.');
    } finally {
      this.publishing.set(false);
    }
  }

  /** Remet en ligne une version précédente (le brouillon en cours est abandonné). */
  async restore(version: number): Promise<string | null> {
    const siteId = this.siteId();
    if (!siteId) return null;
    this.clearTimer();
    // Abandonne ce qui attend : aucun ancien brouillon ne doit repartir après la restauration.
    this.restoring = true;
    this.dirtyDuringSave = false;
    try {
      while (this.inFlight) await this.inFlight;
      await this.api.restore(siteId, version);
      await this.reloadAfterPublish(siteId);
      return null;
    } catch (error) {
      return apiErrorMessage(error, 'La restauration a échoué. Réessayez.');
    } finally {
      this.restoring = false;
    }
  }

  private async reloadAfterPublish(siteId: string): Promise<void> {
    await this.load(siteId);
    this.savedCount.update((count) => count + 1);
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}

function isConflict(error: unknown, code?: string): boolean {
  return (
    error instanceof HttpErrorResponse &&
    error.status === 409 &&
    (!code || (error.error as { code?: string } | null)?.code === code)
  );
}
