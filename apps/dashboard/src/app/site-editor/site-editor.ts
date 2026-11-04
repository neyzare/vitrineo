import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { NgIcon } from '@ng-icons/core';
import {
  addableSections,
  addSection,
  type ComposableSection,
  removeSection,
  SECTION_LABELS,
} from '@weboria/site-schema';
import { hasFeature } from '@weboria/shared-types';
import {
  Badge,
  Button,
  Card,
  Drawer,
  DrawerContent,
  EmptyState,
  PageHeader,
  Skeleton,
} from '@weboria/ui';
import { injectFocusLater } from '../core/focus';
import { formatAgo } from '../core/format';
import { injectIsDesktop } from '../core/layout/viewport';
import { SiteContext } from '../core/site/site-context';
import { IdentityCard } from './identity-card';
import { CityPagesCard } from './city-pages-card';
import { PagesCard } from './pages-card';
import { PreviewCard, type PreviewDevice } from './preview-card';
import { SectionForm } from './section-form';
import { SectionsCard } from './sections-card';
import { SiteEditorApi } from './site-editor-api';
import { SiteEditorStore } from './site-editor-store';
import { VersionHistory } from './version-history';

/** Écran « Mon site » (maquette AppMonSite) : éditeur du site avec aperçu en direct. */
@Component({
  selector: 'vt-site-editor',
  imports: [
    NgIcon,
    Badge,
    Button,
    Card,
    Drawer,
    DrawerContent,
    EmptyState,
    PageHeader,
    Skeleton,
    IdentityCard,
    CityPagesCard,
    PagesCard,
    PreviewCard,
    SectionForm,
    SectionsCard,
    VersionHistory,
  ],
  providers: [SiteEditorStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'flex flex-col gap-4 lg:gap-[22px]',
    '(window:beforeunload)': 'onBeforeUnload($event)',
  },
  templateUrl: './site-editor.html',
})
export class SiteEditor {
  protected readonly store = inject(SiteEditorStore);
  protected readonly site = inject(SiteContext);
  private readonly api = inject(SiteEditorApi);
  private readonly focus = injectFocusLater();

  protected readonly selectedId = signal<string | null>(null);
  protected readonly historyOpen = signal(false);
  protected readonly publishMessage = signal<{ text: string; error: boolean } | null>(null);
  private readonly isDesktop = injectIsDesktop();
  protected readonly device = signal<PreviewDevice>('desktop');

  protected readonly sections = computed(() => this.store.draft()?.content.sections ?? []);
  private readonly plan = computed(() => this.site.layout.value()?.plan ?? null);
  /** Éditeur avancé (Premium, étape 23) : sections et pages. L'API vérifie le même droit. */
  protected readonly advanced = computed(() => hasFeature(this.plan(), 'advancedEditor'));
  protected readonly leads = computed(() => hasFeature(this.plan(), 'leads'));
  protected readonly multiPage = computed(() => hasFeature(this.plan(), 'multiPage'));
  protected readonly addable = computed(() => {
    const content = this.store.draft()?.content;
    return content ? addableSections(content) : [];
  });
  protected readonly selected = computed(() => {
    const index = this.sections().findIndex((section) => section.id === this.selectedId());
    const section = this.sections()[index];
    return section ? { section, index, label: SECTION_LABELS[section.type] } : null;
  });

  protected readonly status = computed(() => this.store.server()?.status ?? null);
  protected readonly publishedAgo = computed(() => {
    const published = this.store.published();
    return published ? formatAgo(published.publishedAt) : null;
  });
  protected readonly changesLabel = computed(() => {
    const count = this.store.changes().length;
    if (!this.store.published()) return 'Pas encore publié';
    if (!count) return null;
    return count > 1 ? `${count} modifications non publiées` : '1 modification non publiée';
  });
  protected readonly saveLabel = computed(() => {
    switch (this.store.saveState()) {
      case 'saving':
      case 'pending':
        return 'Enregistrement…';
      case 'invalid':
        return 'Brouillon non enregistré : corrigez les champs signalés.';
      case 'error':
        return this.store.saveError() ?? 'Enregistrement impossible.';
      case 'conflict':
        return this.store.saveError();
      default:
        return this.store.lastSavedAt() ? 'Brouillon enregistré' : null;
    }
  });

  constructor() {
    effect(() => {
      const siteId = this.site.siteId();
      if (!siteId) return;
      untracked(() => {
        this.selectedId.set(null);
        this.publishMessage.set(null);
        void this.store.load(siteId);
      });
    });
    // Sur mobile, l'aperçu s'ouvre en format téléphone.
    effect(() => {
      const desktop = this.isDesktop();
      untracked(() => this.device.set(desktop ? 'desktop' : 'mobile'));
    });
  }

  /** Section ouverte : le focus va sur son formulaire, affiché sous la liste. */
  protected select(id: string): void {
    const open = this.selectedId() !== id;
    this.selectedId.set(open ? id : null);
    if (open) this.focus('#section-form-title');
  }

  /** Formulaire refermé : le focus revient sur la section dans la liste. */
  protected close(): void {
    const id = this.selectedId();
    this.selectedId.set(null);
    if (id) this.focus(`[data-section-button="${id}"]`);
  }

  protected toggle({ id, enabled }: { id: string; enabled: boolean }): void {
    this.store.updateSection(id, (section) =>
      section.type === 'legal' ? section : { ...section, enabled },
    );
  }

  protected remove(id: string): void {
    if (this.selectedId() === id) this.selectedId.set(null);
    this.store.updateContent((content) => removeSection(content, id));
  }

  /** Section ajoutée : ouverte tout de suite pour en écrire les textes. */
  protected add(type: ComposableSection): void {
    this.store.updateContent((content) => addSection(content, type));
    this.selectedId.set(this.sections().find((section) => section.type === type)?.id ?? null);
    this.focus('#section-form-title');
  }

  protected async publish(): Promise<void> {
    this.publishMessage.set(null);
    const error = await this.store.publish();
    this.publishMessage.set(
      error
        ? { text: error, error: true }
        : { text: 'Vos modifications sont en ligne.', error: false },
    );
  }

  protected readonly restoreVersion = async (version: number): Promise<string | null> => {
    const error = await this.store.restore(version);
    if (!error) {
      this.historyOpen.set(false);
      this.selectedId.set(null);
      this.publishMessage.set({
        text: `La version ${version} est de nouveau en ligne.`,
        error: false,
      });
    }
    return error;
  };

  /** Aperçu plein écran dans un nouvel onglet (lien signé, valable 30 minutes). */
  protected async openPreview(): Promise<void> {
    const siteId = this.store.siteId();
    if (!siteId) return;
    // Onglet ouvert pendant le clic (sinon bloqué comme fenêtre surgissante), rempli ensuite.
    const tab = window.open('about:blank', '_blank');
    try {
      await this.store.flush();
      const { url } = await this.api.previewLink(siteId);
      if (tab) {
        tab.opener = null;
        tab.location.href = url;
      }
    } catch {
      tab?.close();
    }
  }

  /** Le navigateur prévient avant de fermer l'onglet si le brouillon n'est pas enregistré. */
  protected onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.store.hasUnsavedChanges()) event.preventDefault();
  }

  /** Avant de quitter l'écran : enregistre ce qui attend, sinon demande confirmation. */
  async canLeave(): Promise<boolean> {
    if (!this.store.hasUnsavedChanges()) return true;
    if (await this.store.flush()) return true;
    return window.confirm('Certaines modifications ne sont pas enregistrées. Quitter quand même ?');
  }
}
