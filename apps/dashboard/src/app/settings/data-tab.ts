import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import { type DataExportItem, LEAD_RETENTION_MONTHS } from '@weboria/shared-types';
import { Button, Card, Field, Select, TextInput } from '@weboria/ui';
import { frenchDate } from '../billing/billing-page';
import { AuthStore } from '../core/auth/auth-store';
import { apiErrorMessage } from '../core/http-errors';
import { SiteContext } from '../core/site/site-context';
import { SettingRow } from './setting-row';
import { exportDownloadUrl, SettingsApi } from './settings-api';
import { SettingsState } from './settings-state';

/** « 6 mois », « 1 an », « 3 ans ». */
export function retentionLabel(months: number): string {
  if (months < 12) return `${months} mois`;
  const years = months / 12;
  return `${years} an${years > 1 ? 's' : ''}`;
}

/** « 845 Ko », « 2,4 Mo ». */
export function fileSize(bytes: number): string {
  if (bytes < 1_000_000) return `${Math.max(1, Math.round(bytes / 1_000))} Ko`;
  return `${(bytes / 1_000_000).toFixed(1).replace('.', ',')} Mo`;
}

/** Même règle que l'API : espaces et casse ignorés, accents comptés. */
function sameName(a: string, b: string): boolean {
  const normalize = (value: string) => value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('fr-FR');
  return normalize(a) === normalize(b);
}

/**
 * Onglet Données et RGPD (maquette AppParametres) : durée de conservation des prospects,
 * export complet (préparé par le serveur, prévenu par e-mail), suppression du compte avec
 * confirmation forte (nom du site à recopier).
 */
@Component({
  selector: 'vt-data-tab',
  imports: [NgIcon, RouterLink, Button, Card, Field, Select, SettingRow, TextInput],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-[22px]' },
  template: `
    @if (state.settings(); as settings) {
      <vt-card
        title="Données et RGPD"
        subtitle="Vous êtes responsable des données de vos prospects. Weboria vous aide à rester conforme."
        class="gap-0"
      >
        <vt-setting-row
          #retention="vtSettingRow"
          label="Durée de conservation des prospects"
          description="Les fiches sont supprimées automatiquement après ce délai sans activité."
        >
          <select
            vtSelect
            class="h-11 w-[150px] lg:h-[38px]"
            [attr.aria-labelledby]="retention.labelId"
            [attr.aria-describedby]="retention.hintId"
            (change)="setRetention($event)"
          >
            @for (months of retentionOptions; track months) {
              <option [value]="months" [selected]="months === settings.leadRetentionMonths">
                {{ retentionText(months) }}
              </option>
            }
          </select>
        </vt-setting-row>

        <vt-setting-row
          label="Exporter toutes mes données"
          description="Prospects, statistiques et contenus du site, en CSV et JSON."
        >
          <span rowNote class="mt-1 block" aria-live="polite">{{ exportStatus() }}</span>
          @if (readyExport(); as ready) {
            <a vtButton variant="secondary" size="sm" [href]="downloadUrl(ready)" download>
              <ng-icon name="lucideDownload" size="16" />
              Télécharger
            </a>
          } @else {
            <button
              vtButton
              variant="secondary"
              size="sm"
              [attr.aria-disabled]="pendingExport() || state.exporting() || null"
              (click)="state.requestExport()"
            >
              <ng-icon name="lucideDownload" size="16" />
              Exporter
            </button>
          }
        </vt-setting-row>

        <vt-setting-row
          [label]="otherSites() ? 'Supprimer ce site' : 'Supprimer mon compte'"
          description="Supprime le site, les prospects et les statistiques. Action définitive."
        >
          <button
            #deleteButton
            vtButton
            variant="danger"
            size="sm"
            aria-controls="delete-panel"
            [attr.aria-expanded]="confirming()"
            (click)="confirming() ? closeConfirm() : openConfirm()"
          >
            Supprimer
          </button>
        </vt-setting-row>

        @if (confirming()) {
          <form
            id="delete-panel"
            class="mt-1 flex flex-col gap-3.5 rounded-card border border-danger-soft bg-danger-soft/40 p-4"
            aria-labelledby="delete-title"
            (submit)="$event.preventDefault(); deleteAccount()"
          >
            <h3 id="delete-title" class="text-sm font-semibold text-danger-ink">
              Supprimer définitivement {{ settings.siteName }}&nbsp;?
            </h3>
            <ul class="flex list-disc flex-col gap-1 pl-5 text-[13px] leading-[1.5] text-ink-2">
              <li>Votre site est mis hors ligne immédiatement.</li>
              <li>Votre abonnement est résilié, sans nouveau prélèvement.</li>
              <li>Prospects, statistiques, contenus et photos sont effacés.</li>
              <li>Vos factures restent disponibles auprès de notre prestataire de paiement.</li>
            </ul>
            <p class="text-[13px] text-ink-2">
              @if (readyExport(); as ready) {
                Votre export est prêt :
                <a
                  class="py-1 font-semibold text-primary underline hover:text-primary-dark"
                  [href]="downloadUrl(ready)"
                  download
                  >téléchargez-le</a
                >
                avant de continuer, il ne sera plus accessible ensuite.
              } @else if (pendingExport()) {
                Un export est en préparation : attendez l’e-mail et téléchargez-le avant de
                supprimer votre compte.
              } @else {
                Pensez à
                <button
                  type="button"
                  class="cursor-pointer py-1 font-semibold text-primary underline hover:text-primary-dark"
                  (click)="state.requestExport()"
                >
                  exporter vos données
                </button>
                et à télécharger l’archive avant de continuer.
              }
            </p>
            <vt-field
              #f="vtField"
              class="max-w-[420px]"
              [label]="'Recopiez « ' + settings.siteName + ' » pour confirmer'"
              controlId="delete-confirmation"
              [error]="deleteError() ?? undefined"
            >
              <input
                #confirmationInput
                vtInput
                id="delete-confirmation"
                autocomplete="off"
                [attr.aria-describedby]="f.describedBy()"
                [attr.aria-invalid]="deleteError() ? true : null"
                [value]="confirmation()"
                (input)="confirmation.set($any($event.target).value)"
              />
            </vt-field>
            @if (hasPassword()) {
              <!-- Nouvelle authentification : une session ouverte ne suffit pas à tout effacer. -->
              <vt-field
                #p="vtField"
                class="max-w-[420px]"
                label="Votre mot de passe"
                controlId="delete-password"
              >
                <input
                  vtInput
                  id="delete-password"
                  type="password"
                  autocomplete="current-password"
                  [attr.aria-describedby]="p.describedBy()"
                  [value]="password()"
                  (input)="password.set($any($event.target).value)"
                />
              </vt-field>
            }
            <div class="flex flex-wrap items-center gap-2">
              <button
                vtButton
                type="submit"
                variant="danger-solid"
                [attr.aria-disabled]="!canDelete() || deleting() || null"
              >
                Supprimer définitivement
              </button>
              <button vtButton variant="ghost" (click)="closeConfirm()">Annuler</button>
            </div>
          </form>
        }
      </vt-card>

      <p class="text-[13px] text-muted">
        Comment Weboria traite vos données :
        <a routerLink="/confidentialite" class="font-semibold text-primary hover:text-primary-dark"
          >politique de confidentialité</a
        >.
      </p>
    }
  `,
})
export class DataTab {
  protected readonly state = inject(SettingsState);
  private readonly api = inject(SettingsApi);
  private readonly site = inject(SiteContext);
  private readonly store = inject(AuthStore);
  private readonly router = inject(Router);

  protected readonly retentionOptions = LEAD_RETENTION_MONTHS;
  protected readonly retentionText = retentionLabel;
  protected readonly confirming = signal(false);
  protected readonly confirmation = signal('');
  protected readonly password = signal('');
  /** Compte avec mot de passe : il est redemandé ; compte Google seul : connexion récente. */
  protected readonly hasPassword = computed(() => this.store.user()?.hasPassword ?? true);
  protected readonly deleting = signal(false);
  protected readonly deleteError = signal<string | null>(null);

  private readonly lastExport = computed(() => this.state.settings()?.lastExport ?? null);
  protected readonly pendingExport = computed(() => this.lastExport()?.status === 'PENDING');
  protected readonly readyExport = computed(() => {
    const last = this.lastExport();
    return last?.status === 'READY' && last.expiresAt && Date.parse(last.expiresAt) > Date.now()
      ? last
      : null;
  });
  protected readonly exportStatus = computed(() => {
    const last = this.lastExport();
    if (!last) return '';
    if (last.status === 'PENDING')
      return 'Préparation en cours : vous recevrez un e-mail dès qu’il sera prêt.';
    if (last.status === 'FAILED')
      return 'Le dernier export n’a pas abouti. Vous pouvez le relancer.';
    const ready = this.readyExport();
    return ready?.expiresAt
      ? `Export prêt${ready.size ? ` (${fileSize(ready.size)})` : ''}, disponible jusqu’au ${frenchDate(new Date(ready.expiresAt), 'long', 'if-other')}.`
      : '';
  });
  /** Propriétaire d'autres sites : son compte reste, seul ce site est supprimé. */
  protected readonly otherSites = computed(() => this.store.sites().length > 1);
  protected readonly canDelete = computed(() => {
    const name = this.state.settings()?.siteName;
    return !!name && sameName(this.confirmation(), name);
  });

  protected setRetention(event: Event): void {
    void this.state.setRetention(Number((event.target as HTMLSelectElement).value));
  }

  protected downloadUrl(item: DataExportItem): string {
    return exportDownloadUrl(this.site.siteId() ?? '', item.id);
  }

  private readonly injector = inject(Injector);
  private readonly deleteButton = viewChild<ElementRef<HTMLButtonElement>>('deleteButton');
  private readonly confirmationInput = viewChild<ElementRef<HTMLInputElement>>('confirmationInput');

  /** Ouvre le panneau et y place le focus (lecteurs d'écran, clavier). */
  protected openConfirm(): void {
    this.confirmation.set('');
    this.password.set('');
    this.deleteError.set(null);
    this.confirming.set(true);
    afterNextRender(() => this.confirmationInput()?.nativeElement.focus(), {
      injector: this.injector,
    });
  }

  /** Referme le panneau et rend le focus au bouton qui l'a ouvert. */
  protected closeConfirm(): void {
    this.confirming.set(false);
    this.deleteButton()?.nativeElement.focus();
  }

  protected async deleteAccount(): Promise<void> {
    const siteId = this.site.siteId();
    if (!siteId || this.deleting()) return;
    if (!this.canDelete()) {
      this.deleteError.set('Recopiez exactement le nom de votre site.');
      return;
    }
    if (this.hasPassword() && !this.password()) {
      this.deleteError.set('Saisissez votre mot de passe pour confirmer.');
      return;
    }
    this.deleting.set(true);
    this.deleteError.set(null);
    try {
      await this.api.deleteAccount(siteId, this.confirmation(), this.password() || undefined);
      await this.store.refresh();
      // Plus aucun site : la session va disparaître avec le compte.
      if (this.store.sites().length === 0) await this.store.logout();
      await this.router.navigateByUrl('/compte-supprime');
    } catch (error) {
      this.deleteError.set(apiErrorMessage(error, 'Suppression impossible. Réessayez.'));
    } finally {
      this.deleting.set(false);
    }
  }
}
