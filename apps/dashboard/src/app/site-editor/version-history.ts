import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  OnInit,
  output,
  signal,
} from '@angular/core';
import { NgIcon } from '@ng-icons/core';
import type { SiteVersionSummary } from '@weboria/shared-types';
import { Badge, Button, EmptyState, Skeleton } from '@weboria/ui';
import { injectFocusLater } from '../core/focus';
import { apiErrorMessage } from '../core/http-errors';
import { SiteEditorApi } from './site-editor-api';

const DATE_TIME = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

/**
 * Historique des publications (contenu du tiroir « Historique ») : chaque version peut être
 * remise en ligne, après confirmation (le brouillon en cours est alors abandonné).
 */
@Component({
  selector: 'vt-version-history',
  imports: [NgIcon, Badge, Button, EmptyState, Skeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-3' },
  template: `
    <p class="text-sm text-muted">
      Chaque publication est gardée. Remettre en ligne une version publie une copie de celle-ci.
    </p>
    @if (hasUnpublished()) {
      <p class="rounded-control bg-accent-soft px-3 py-2.5 text-[13px] text-badge-amber-ink">
        Vos modifications non publiées seront remplacées par la version restaurée.
      </p>
    }
    @if (error()) {
      <p class="text-sm text-error" role="alert">{{ error() }}</p>
    }
    @if (versions(); as items) {
      @if (items.length) {
        <ol class="flex flex-col">
          @for (item of items; track item.version) {
            <li class="flex flex-col gap-2 border-b border-line-soft py-3 last:border-b-0">
              <div class="flex items-center gap-2">
                <span class="text-sm font-semibold">Version {{ item.version }}</span>
                @if (item.status === 'PUBLISHED') {
                  <vt-badge tone="green">En ligne</vt-badge>
                }
                <span class="flex-1"></span>
                @if (item.status !== 'PUBLISHED' && confirming() !== item.version) {
                  <button
                    vtButton
                    variant="secondary"
                    size="sm"
                    [disabled]="busy()"
                    [attr.data-restore]="item.version"
                    (click)="confirm(item.version)"
                  >
                    <ng-icon name="lucideRotateCcw" size="14" aria-hidden="true" />Restaurer
                  </button>
                }
              </div>
              <span class="text-[13px] text-muted">{{ caption(item) }}</span>
              @if (confirming() === item.version) {
                <div
                  class="flex flex-wrap items-center gap-2 rounded-control bg-panel p-2.5"
                  role="group"
                  [attr.aria-label]="'Confirmer la restauration de la version ' + item.version"
                >
                  <span class="flex-1 text-[13px]">Remettre cette version en ligne ?</span>
                  <button
                    vtButton
                    variant="ghost"
                    size="sm"
                    [disabled]="busy()"
                    data-cancel-restore
                    (click)="cancel(item.version)"
                  >
                    Annuler
                  </button>
                  <button vtButton size="sm" [disabled]="busy()" (click)="restore(item.version)">
                    {{ busy() ? 'Restauration…' : 'Remettre en ligne' }}
                  </button>
                </div>
              }
            </li>
          }
        </ol>
      } @else {
        <vt-empty-state
          icon="lucideHistory"
          title="Aucune publication"
          description="Votre première publication apparaîtra ici."
        />
      }
    } @else if (!error()) {
      <div class="flex flex-col gap-2" aria-busy="true">
        <span class="sr-only" role="status">Chargement de l’historique…</span>
        @for (i of [1, 2, 3]; track i) {
          <vt-skeleton class="h-14 w-full" />
        }
      </div>
    }
  `,
})
export class VersionHistory implements OnInit {
  readonly siteId = input.required<string>();
  readonly hasUnpublished = input(false);
  /** Restauration demandée et confirmée ; le parent renvoie un message d'erreur ou `null`. */
  readonly restoreVersion = input.required<(version: number) => Promise<string | null>>();
  readonly restored = output<number>();

  private readonly api = inject(SiteEditorApi);
  private readonly focusLater = injectFocusLater();

  /** La confirmation remplace le bouton : le focus va sur « Annuler », puis y revient. */
  protected confirm(version: number): void {
    this.confirming.set(version);
    this.focusLater('[data-cancel-restore]');
  }

  protected cancel(version: number): void {
    this.confirming.set(null);
    this.focusLater(`[data-restore="${version}"]`);
  }
  protected readonly versions = signal<SiteVersionSummary[] | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly confirming = signal<number | null>(null);
  protected readonly busy = signal(false);

  async ngOnInit(): Promise<void> {
    try {
      this.versions.set((await this.api.versions(this.siteId())).items);
    } catch (error) {
      this.error.set(apiErrorMessage(error, 'Impossible de charger l’historique.'));
    }
  }

  protected caption(item: SiteVersionSummary): string {
    const date = `Publiée le ${DATE_TIME.format(new Date(item.publishedAt))}`;
    return item.restoredFromVersion
      ? `${date}, copie de la version ${item.restoredFromVersion}`
      : date;
  }

  protected async restore(version: number): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    const message = await this.restoreVersion()(version);
    this.busy.set(false);
    if (message) {
      this.error.set(message);
      return;
    }
    this.restored.emit(version);
  }
}
