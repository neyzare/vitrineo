import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import {
  type DnsRecord,
  type DomainStatus,
  type DomainSuggestion,
  type DomainTransferCodeResponse,
  normalizeCustomHostname,
  type SiteDomain,
  type SiteDomainsResponse,
} from '@weboria/shared-types';
import { Badge, Button, Card, Field, PageHeader, TextInput, type Tone } from '@weboria/ui';
import { frenchDate } from '../billing/billing-page';
import { apiErrorMessage } from '../core/http-errors';
import { SiteContext } from '../core/site/site-context';
import { DomainSuggestions } from './domain-suggestions';
import { AuthStore } from '../core/auth/auth-store';
import { DomainsApi } from './domains-api';

const STATUS_BADGES: Readonly<Record<DomainStatus, { label: string; tone: Tone }>> = {
  ACTIVE: { label: 'Actif', tone: 'green' },
  REGISTERING: { label: 'Commande en cours', tone: 'blue' },
  PENDING_VERIFICATION: { label: 'En attente', tone: 'amber' },
  VERIFIED: { label: 'En attente', tone: 'amber' },
  FAILED: { label: 'À corriger', tone: 'red' },
  EXPIRED: { label: 'Expiré', tone: 'neutral' },
};

/** Tant qu'un domaine est en commande ou en vérification, l'écran se met à jour seul. */
const REFRESH_MS = 20_000;

/**
 * Écran Nom de domaine (depuis la carte de l'écran Abonnement) : adresses du site et leur
 * état, instructions DNS d'un domaine relié, choix du domaine inclus dans la formule, code de
 * transfert d'un domaine acheté. Modifications réservées au propriétaire.
 */
@Component({
  selector: 'vt-domains-page',
  imports: [
    FormsModule,
    RouterLink,
    NgIcon,
    Badge,
    Button,
    Card,
    Field,
    PageHeader,
    TextInput,
    DomainSuggestions,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-[22px]' },
  template: `
    <vt-page-header
      title="Nom de domaine"
      subtitle="L’adresse de votre site : le domaine inclus dans votre formule, ou celui que vous avez déjà."
    >
      <a vtButton variant="secondary" routerLink="/abonnement">
        <ng-icon name="lucideArrowLeft" size="16" aria-hidden="true" />
        Abonnement
      </a>
    </vt-page-header>

    <div aria-live="polite" class="contents">
      @if (notice()) {
        <p
          #messageBox
          tabindex="-1"
          class="scroll-mt-6 rounded-card border border-primary-border bg-primary-soft px-4 py-3 text-sm text-primary-dark focus:outline-none"
        >
          {{ notice() }}
        </p>
      }
      @if (error()) {
        <p
          #messageBox
          tabindex="-1"
          class="scroll-mt-6 rounded-field bg-danger-soft px-3.5 py-2.5 text-[13px] font-medium text-danger-ink focus:outline-none"
        >
          {{ error() }}
        </p>
      }
    </div>

    @if (data(); as data) {
      <vt-card>
        <h2 class="text-base font-semibold">Vos adresses</h2>
        <ul class="flex flex-col divide-y divide-line-soft">
          @for (domain of data.domains; track domain.id) {
            <li class="flex flex-col gap-3 py-4 first:pt-0 last:pb-0">
              <div class="flex flex-wrap items-center gap-2.5">
                <span class="min-w-0 font-display text-lg font-bold [overflow-wrap:anywhere]">{{
                  domain.hostname
                }}</span>
                <vt-badge [tone]="badge(domain).tone">{{ badge(domain).label }}</vt-badge>
                @if (domain.isPrimary && domain.status === 'ACTIVE') {
                  <vt-badge tone="dark">Adresse principale</vt-badge>
                }
              </div>
              <p class="text-sm text-ink-2">{{ describe(domain) }}</p>
              @if (domain.issue) {
                <p
                  class="flex items-start gap-2 text-[13px]"
                  [class]="domain.status === 'FAILED' ? 'text-error' : 'text-muted'"
                >
                  <ng-icon
                    name="lucideTriangleAlert"
                    size="14"
                    class="mt-0.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span
                    >{{ domain.issue }}
                    @if (domain.lastCheckedAt) {
                      (vérifié {{ checkedAt(domain.lastCheckedAt) }})
                    }
                  </span>
                </p>
              }
              @if (domain.dns; as records) {
                <div class="relative overflow-x-auto rounded-tile border border-line">
                  <table class="w-full min-w-[560px] text-left text-sm">
                    <caption class="sr-only">
                      Enregistrements DNS à créer pour
                      {{
                        domain.hostname
                      }}
                    </caption>
                    <thead class="bg-background text-xs font-semibold text-faint">
                      <tr>
                        <th scope="col" class="px-3.5 py-2.5">Type</th>
                        <th scope="col" class="px-3.5 py-2.5">Nom</th>
                        <th scope="col" class="px-3.5 py-2.5">Valeur</th>
                        <th scope="col" class="px-3.5 py-2.5">
                          <span class="sr-only">Copier</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (record of records; track record.type + record.name) {
                        <tr class="border-t border-line-soft">
                          <td class="px-3.5 py-2.5 font-semibold">{{ record.type }}</td>
                          <td class="px-3.5 py-2.5 font-mono text-[13px] break-all">
                            {{ record.name }}
                          </td>
                          <td class="px-3.5 py-2.5 font-mono text-[13px] break-all">
                            {{ record.value }}
                          </td>
                          <td class="px-3.5 py-2.5 text-right">
                            <button
                              vtButton
                              variant="ghost"
                              size="sm"
                              [attr.aria-label]="
                                copied() === record.value
                                  ? 'Valeur ' + record.type + ' copiée'
                                  : 'Copier la valeur ' + record.type + ' pour ' + record.name
                              "
                              (click)="copy(record)"
                            >
                              {{ copied() === record.value ? 'Copié' : 'Copier' }}
                            </button>
                          </td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
                <p class="text-[13px] text-muted">
                  À créer chez votre hébergeur de domaine (OVH, Gandi, IONOS…). La vérification est
                  automatique ; la prise en compte des DNS peut prendre quelques heures.
                </p>
              }
              @if (isOwner()) {
                <div class="flex flex-wrap items-center gap-2">
                  @if (domain.type === 'CUSTOM' && !domain.managedByWeboria) {
                    @if (domain.status !== 'ACTIVE') {
                      <button
                        vtButton
                        variant="secondary"
                        size="sm"
                        [disabled]="busy() === domain.id"
                        (click)="check(domain)"
                      >
                        Vérifier maintenant
                      </button>
                    }
                    <button
                      vtButton
                      variant="ghost"
                      size="sm"
                      [disabled]="busy() === domain.id"
                      (click)="remove(domain)"
                    >
                      Retirer
                    </button>
                  }
                  @if (
                    domain.managedByWeboria &&
                    (domain.status === 'ACTIVE' || domain.status === 'PENDING_VERIFICATION')
                  ) {
                    <button
                      vtButton
                      variant="ghost"
                      size="sm"
                      id="transfert"
                      [disabled]="busy() === domain.id"
                      (click)="askTransferCode(domain)"
                    >
                      Obtenir le code de transfert
                    </button>
                  }
                </div>
              }
              @if (transferFor() === domain.id) {
                <!-- Nouvelle authentification : ce code suffit à emporter le domaine. -->
                <form
                  class="flex flex-col gap-2.5 sm:flex-row sm:items-end"
                  (submit)="$event.preventDefault(); transferCode(domain, transferPassword.value)"
                >
                  <vt-field
                    class="w-full sm:max-w-[320px]"
                    label="Votre mot de passe"
                    controlId="transfer-password"
                  >
                    <input
                      #transferPassword
                      vtInput
                      id="transfer-password"
                      type="password"
                      autocomplete="current-password"
                      required
                    />
                  </vt-field>
                  <button vtButton type="submit" [disabled]="busy() === domain.id">
                    Afficher le code
                  </button>
                  <button vtButton variant="ghost" (click)="transferFor.set(null)">Annuler</button>
                </form>
              }
              @if (transfer(); as transfer) {
                @if (transfer.hostname === domain.hostname) {
                  <div class="flex flex-col gap-1.5 rounded-tile bg-background p-3.5 text-sm">
                    <span class="text-ink-2"
                      >Code de transfert (AuthInfo) de {{ transfer.hostname }} :</span
                    >
                    <code class="font-mono text-base font-semibold break-all">{{
                      transfer.code
                    }}</code>
                    <span class="text-[13px] text-muted"
                      >Donnez-le au registrar qui accueillera votre domaine. Il vous appartient :
                      vous pouvez le déplacer à tout moment.</span
                    >
                  </div>
                }
              }
            </li>
          }
        </ul>
      </vt-card>

      @if (data.includedDomainAvailable) {
        <vt-card>
          <div class="flex flex-col gap-1">
            <h2 class="text-base font-semibold">Votre nom de domaine inclus</h2>
            <p class="text-sm text-muted">
              Un domaine en .fr ou .com est inclus dans votre formule. Il est renouvelé tant que
              vous êtes abonné, et il vous appartient.
            </p>
          </div>
          @if (!isOwner()) {
            <p class="text-sm text-muted">Seul le propriétaire du site peut le choisir.</p>
          } @else if (!data.canPurchase) {
            <p class="text-sm text-ink-2">
              Le domaine inclus se choisit avec un abonnement payé et à jour.
              <a routerLink="/abonnement" class="font-semibold">Voir mon abonnement</a>
            </p>
          } @else {
            <form class="flex flex-col gap-2.5 sm:flex-row" role="search" (ngSubmit)="search()">
              <label
                class="flex h-11 w-full min-w-0 items-center gap-2.5 rounded-field border border-field-border bg-surface px-3.5 sm:flex-1 focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-primary"
              >
                <ng-icon
                  name="lucideGlobe"
                  size="16"
                  class="shrink-0 text-primary"
                  aria-hidden="true"
                />
                <input
                  class="min-w-0 flex-1 bg-transparent text-base outline-none lg:text-[15px]"
                  aria-label="Nom de domaine recherché"
                  name="query"
                  autocomplete="off"
                  spellcheck="false"
                  maxlength="100"
                  placeholder="plomberie-martin"
                  [(ngModel)]="query"
                />
              </label>
              <button vtButton variant="dark" type="submit" [disabled]="searching()">
                Rechercher
              </button>
            </form>
            @if (suggestions().length) {
              <fieldset class="overflow-hidden rounded-tile border border-line">
                <legend class="sr-only">Noms disponibles</legend>
                <vt-domain-suggestions
                  name="domaine-inclus"
                  [suggestions]="suggestions()"
                  [(selected)]="selected"
                />
              </fieldset>
              <div>
                <button
                  vtButton
                  [disabled]="!selected() || busy() === 'purchase'"
                  (click)="purchase()"
                >
                  Choisir {{ selected() ?? 'ce domaine' }}
                </button>
              </div>
            }
          }
        </vt-card>
      }

      @if (isOwner()) {
        <vt-card>
          <form id="relier" class="flex flex-col gap-3" (ngSubmit)="connect()">
            <div class="flex flex-col gap-1">
              <h2 class="text-base font-semibold">Relier un domaine que vous avez déjà</h2>
              <p class="text-sm text-muted">
                Votre domaine reste chez votre hébergeur actuel : vous ajoutez quelques
                enregistrements DNS, on vérifie et on active le certificat SSL.
              </p>
            </div>
            <div class="flex flex-col gap-2.5 sm:flex-row sm:items-start">
              <vt-field
                class="w-full sm:flex-1"
                label="Votre nom de domaine"
                controlId="own-domain"
                [error]="connectError() ?? undefined"
                #ownField="vtField"
              >
                <input
                  vtInput
                  id="own-domain"
                  name="ownDomain"
                  autocomplete="off"
                  spellcheck="false"
                  placeholder="mon-entreprise.fr"
                  [attr.aria-invalid]="connectError() ? true : null"
                  [attr.aria-describedby]="ownField.describedBy()"
                  [(ngModel)]="ownDomain"
                  (ngModelChange)="connectError.set(null)"
                />
              </vt-field>
              <button
                vtButton
                variant="secondary"
                type="submit"
                class="sm:mt-[25px]"
                [disabled]="busy() === 'connect'"
              >
                Relier ce domaine
              </button>
            </div>
          </form>
        </vt-card>
      }
    } @else if (loadError()) {
      <vt-card>
        <p class="text-sm text-ink-2">{{ loadError() }}</p>
        <div><button vtButton variant="secondary" (click)="load()">Réessayer</button></div>
      </vt-card>
    } @else {
      <p class="text-sm text-muted" aria-live="polite">Chargement…</p>
    }
  `,
})
export class DomainsPage {
  private readonly api = inject(DomainsApi);
  private readonly site = inject(SiteContext);
  private readonly auth = inject(AuthStore);
  private readonly injector = inject(Injector);
  private readonly fragment = inject(ActivatedRoute).snapshot.fragment;

  protected readonly data = signal<SiteDomainsResponse | null>(null);
  protected readonly loadError = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);
  /** Action en cours : identifiant du domaine, `purchase` ou `connect`. */
  protected readonly busy = signal<string | null>(null);
  protected readonly copied = signal<string | null>(null);
  /** Domaine dont on demande le code : le mot de passe est à saisir. */
  protected readonly transferFor = signal<string | null>(null);
  protected readonly transfer = signal<DomainTransferCodeResponse | null>(null);

  protected query = '';
  protected readonly suggestions = signal<DomainSuggestion[]>([]);
  protected readonly searching = signal(false);
  protected readonly selected = signal<string | null>(null);
  protected ownDomain = '';
  protected readonly connectError = signal<string | null>(null);
  private readonly messageBox = viewChild<ElementRef<HTMLElement>>('messageBox');
  private fragmentPending = !!this.fragment;

  protected readonly isOwner = computed(() => this.site.site()?.role === 'OWNER');
  private readonly siteName = computed(() => this.site.site()?.name ?? '');

  constructor() {
    void this.load().then(() => {
      // Sans recherche initiale, la page est complète : la section visée est affichée.
      if (!this.searching()) this.focusFragment();
    });
    const timer = setInterval(() => {
      const pending = this.data()?.domains.some((domain) =>
        ['REGISTERING', 'PENDING_VERIFICATION'].includes(domain.status),
      );
      if (pending && document.visibilityState === 'visible') void this.load();
    }, REFRESH_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  async load(): Promise<void> {
    const siteId = this.site.siteId();
    if (!siteId) return;
    this.loadError.set(null);
    try {
      const data = await this.api.list(siteId);
      this.data.set(data);
      if (data.includedDomainAvailable && data.canPurchase && !this.query) {
        this.query = this.siteName();
        if (this.query && this.isOwner()) void this.search();
      }
    } catch (error) {
      this.loadError.set(apiErrorMessage(error, 'Impossible de charger vos domaines.'));
    }
  }

  /** Arrivée depuis « Transférer » ou « Ajouter un domaine » : section ciblée. */
  private focusFragment(): void {
    if (!this.fragmentPending || !this.fragment) return;
    this.fragmentPending = false;
    afterNextRender(
      () => {
        const target = document.getElementById(this.fragment ?? '');
        target?.scrollIntoView({ block: 'center' });
        target?.querySelector<HTMLElement>('input')?.focus();
      },
      { injector: this.injector },
    );
  }

  protected badge(domain: SiteDomain): { label: string; tone: Tone } {
    return STATUS_BADGES[domain.status];
  }

  protected describe(domain: SiteDomain): string {
    if (domain.type === 'SUBDOMAIN') {
      return 'Adresse gratuite, toujours active. Certificat SSL géré pour vous.';
    }
    if (domain.managedByWeboria) {
      switch (domain.status) {
        case 'REGISTERING':
          return 'Inclus dans votre formule. Commande en cours : le domaine est réservé dès le premier paiement de votre abonnement.';
        case 'PENDING_VERIFICATION':
          return 'Inclus dans votre formule. DNS et certificat SSL en cours de configuration.';
        case 'ACTIVE':
          return domain.expiresAt
            ? `Inclus dans votre formule. Renouvelé automatiquement le ${frenchDate(new Date(domain.expiresAt), 'long')}. DNS et certificat SSL gérés pour vous.`
            : 'Inclus dans votre formule. DNS et certificat SSL gérés pour vous.';
        case 'EXPIRED':
          return 'Domaine expiré, non renouvelé.';
        default:
          return 'Commande impossible : choisissez un autre nom ci-dessous.';
      }
    }
    switch (domain.status) {
      case 'ACTIVE':
        return 'Domaine relié. Certificat SSL géré pour vous.';
      case 'FAILED':
        return 'Domaine relié, pas encore servi : corrigez les enregistrements DNS ci-dessous puis relancez la vérification.';
      default:
        return 'Domaine relié : créez les enregistrements DNS ci-dessous. Votre site reste en ligne sur son adresse gratuite en attendant.';
    }
  }

  protected checkedAt(value: string): string {
    const date = new Date(value);
    const time = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' }).format(
      date,
    );
    return `le ${frenchDate(date, 'long', 'if-other')} à ${time}`;
  }

  protected async search(): Promise<void> {
    const siteId = this.site.siteId();
    const query = this.query.trim();
    if (!siteId || !query || this.searching()) return;
    this.searching.set(true);
    this.error.set(null);
    try {
      const { suggestions } = await this.api.search(siteId, query);
      this.suggestions.set(suggestions);
      this.selected.set(suggestions.find((item) => item.included)?.hostname ?? null);
      if (!suggestions.some((item) => item.included)) {
        this.notice.set('Aucun nom inclus disponible pour cette recherche : essayez une variante.');
      } else {
        this.notice.set(null);
      }
    } catch (error) {
      this.error.set(apiErrorMessage(error, 'Recherche impossible pour le moment.'));
    } finally {
      this.searching.set(false);
      // Liste affichée : la section visée par le lien (« Transférer ») n'est plus déplacée.
      this.focusFragment();
    }
  }

  protected async purchase(): Promise<void> {
    const siteId = this.site.siteId();
    const hostname = this.selected();
    if (!siteId || !hostname) return;
    const confirmed = confirm(
      `Choisir ${hostname} ? Il est inclus dans votre formule, renouvelé tant que vous êtes abonné, et ne pourra pas être remplacé par un autre nom ensuite.`,
    );
    if (!confirmed) return;
    await this.run('purchase', async () => {
      await this.api.purchase(siteId, hostname);
      this.suggestions.set([]);
      this.notice.set(
        `${hostname} est commandé. Il sera actif dans quelques minutes, avec son certificat SSL.`,
      );
    });
  }

  protected async connect(): Promise<void> {
    const siteId = this.site.siteId();
    const hostname = normalizeCustomHostname(this.ownDomain);
    if (!siteId) return;
    if (!hostname) {
      this.connectError.set('Saisissez votre nom de domaine, par exemple mon-entreprise.fr.');
      document.getElementById('own-domain')?.focus();
      return;
    }
    await this.run('connect', async () => {
      await this.api.connect(siteId, hostname);
      this.ownDomain = '';
      this.notice.set(`${hostname} est relié : créez les enregistrements DNS indiqués.`);
    });
  }

  protected async check(domain: SiteDomain): Promise<void> {
    const siteId = this.site.siteId();
    if (!siteId) return;
    await this.run(domain.id, async () => {
      await this.api.check(siteId, domain.id);
      this.notice.set(
        `Vérification du domaine ${domain.hostname} lancée : résultat dans un instant.`,
      );
      setTimeout(() => void this.load(), 4_000);
    });
  }

  protected async remove(domain: SiteDomain): Promise<void> {
    const siteId = this.site.siteId();
    if (!siteId) return;
    if (!confirm(`Retirer ${domain.hostname} de votre site ?`)) return;
    await this.run(domain.id, async () => {
      await this.api.remove(siteId, domain.id);
      this.notice.set(`${domain.hostname} est retiré de votre site.`);
    });
  }

  /** Compte avec mot de passe : il est redemandé ; compte Google seul : connexion récente. */
  protected askTransferCode(domain: SiteDomain): void {
    if (this.auth.user()?.hasPassword === false) {
      void this.transferCode(domain);
      return;
    }
    this.transferFor.set(domain.id);
    afterNextRender(() => document.getElementById('transfer-password')?.focus(), {
      injector: this.injector,
    });
  }

  protected async transferCode(domain: SiteDomain, password?: string): Promise<void> {
    const siteId = this.site.siteId();
    if (!siteId) return;
    await this.run(
      domain.id,
      async () => {
        this.transfer.set(await this.api.transferCode(siteId, domain.id, password));
        this.transferFor.set(null);
      },
      false,
    );
  }

  /** Message affiché en haut de page : amené à l'écran et annoncé. */
  private showMessage(): void {
    if (!this.notice() && !this.error()) return;
    afterNextRender(
      () => {
        const box = this.messageBox()?.nativeElement;
        box?.scrollIntoView({ block: 'nearest' });
        box?.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }

  protected async copy(record: DnsRecord): Promise<void> {
    try {
      await navigator.clipboard.writeText(record.value);
      this.copied.set(record.value);
      setTimeout(() => this.copied.set(null), 2_000);
    } catch {
      this.error.set('Copie impossible : sélectionnez la valeur à la main.');
    }
  }

  private async run(key: string, action: () => Promise<void>, reload = true): Promise<void> {
    if (this.busy()) return;
    this.busy.set(key);
    this.error.set(null);
    try {
      await action();
      if (reload) await this.load();
    } catch (error) {
      this.error.set(apiErrorMessage(error, 'Action impossible pour le moment. Réessayez.'));
    } finally {
      this.busy.set(null);
      this.showMessage();
    }
  }
}
