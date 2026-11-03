import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  OnInit,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  type InvitationPreviewResponse,
  SITE_ROLE_DESCRIPTIONS,
  SITE_ROLE_LABELS,
} from '@weboria/shared-types';
import { Button } from '@weboria/ui';
import { AuthLayout } from '../auth/auth-layout';
import { AuthStore } from '../core/auth/auth-store';
import { apiErrorMessage } from '../core/http-errors';
import { SettingsApi } from './settings-api';

/**
 * Lien de l'e-mail d'invitation (`/invitation?jeton=…`). Sans session : connexion ou création
 * de compte, puis retour ici. Avec la bonne adresse : un clic pour rejoindre l'espace.
 */
@Component({
  selector: 'vt-invitation-page',
  imports: [RouterLink, AuthLayout, Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <vt-auth-layout [heading]="heading()" [subheading]="subheading()">
      <div aria-live="polite" class="contents">
        @if (error()) {
          <p
            class="rounded-field bg-danger-soft px-3.5 py-2.5 text-[13px] font-medium text-danger-ink"
          >
            {{ error() }}
          </p>
        }
      </div>

      @if (preview(); as invitation) {
        <p
          class="rounded-card border border-line bg-background px-4 py-3 text-sm leading-[1.5] text-ink-2"
        >
          <span class="font-semibold text-ink">{{ roleLabels[invitation.role] }}</span> :
          {{ roleDescriptions[invitation.role] }}
        </p>

        @if (!store.isAuthenticated()) {
          <div class="flex flex-col gap-3">
            <a
              vtButton
              size="lg"
              routerLink="/creer-mon-site"
              [queryParams]="{ redirect: returnUrl(), email: invitation.email }"
            >
              Créer mon compte
            </a>
            <a
              vtButton
              size="lg"
              variant="secondary"
              routerLink="/connexion"
              [queryParams]="{ redirect: returnUrl() }"
            >
              J’ai déjà un compte
            </a>
          </div>
        } @else if (wrongAccount()) {
          <p class="text-sm leading-[1.5] text-ink-2">
            Vous êtes connecté avec {{ store.user()?.email }}. Cette invitation est destinée à
            {{ invitation.email }} : connectez-vous avec cette adresse.
          </p>
          <button vtButton size="lg" variant="secondary" (click)="switchAccount()">
            Changer de compte
          </button>
        } @else {
          <button vtButton size="lg" [attr.aria-disabled]="pending() || null" (click)="accept()">
            Rejoindre l’espace
          </button>
        }
      } @else if (!error()) {
        <p class="text-sm text-muted">Chargement de l’invitation…</p>
      } @else {
        <a vtButton variant="secondary" routerLink="/">Retour à l’accueil</a>
      }
    </vt-auth-layout>
  `,
})
export class InvitationPage implements OnInit {
  protected readonly store = inject(AuthStore);
  private readonly api = inject(SettingsApi);
  private readonly router = inject(Router);

  /** Jeton du lien (`?jeton=`). */
  readonly jeton = input<string>();

  protected readonly roleLabels = SITE_ROLE_LABELS;
  protected readonly roleDescriptions = SITE_ROLE_DESCRIPTIONS;
  protected readonly preview = signal<InvitationPreviewResponse | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly pending = signal(false);

  protected readonly heading = computed(() => {
    const invitation = this.preview();
    return invitation ? `Rejoignez ${invitation.siteName}` : 'Invitation';
  });
  protected readonly subheading = computed(() => {
    const invitation = this.preview();
    if (!invitation) return 'Rejoignez l’espace Weboria d’un professionnel.';
    return `${invitation.invitedBy ?? 'Le propriétaire du site'} vous invite à suivre son site et ses demandes sur Weboria.`;
  });
  protected readonly wrongAccount = computed(() => {
    const email = this.store.user()?.email;
    const invitation = this.preview();
    return !!email && !!invitation && email !== invitation.email;
  });

  async ngOnInit(): Promise<void> {
    const token = this.jeton();
    if (!token) {
      this.error.set('Ce lien d’invitation est incomplet. Ouvrez-le depuis l’e-mail reçu.');
      return;
    }
    try {
      const [preview] = await Promise.all([
        this.api.previewInvitation(token),
        this.store.ensureLoaded(),
      ]);
      this.preview.set(preview);
    } catch (error) {
      this.error.set(apiErrorMessage(error, 'Impossible d’ouvrir cette invitation.'));
    }
  }

  protected returnUrl(): string {
    return `/invitation?jeton=${encodeURIComponent(this.jeton() ?? '')}`;
  }

  protected async accept(): Promise<void> {
    const token = this.jeton();
    if (!token || this.pending()) return;
    this.pending.set(true);
    this.error.set(null);
    try {
      const { siteId } = await this.api.acceptInvitation(token);
      await this.store.refresh();
      this.store.selectSite(siteId);
      await this.router.navigateByUrl('/');
    } catch (error) {
      this.error.set(apiErrorMessage(error, 'Impossible de rejoindre cet espace. Réessayez.'));
    } finally {
      this.pending.set(false);
    }
  }

  protected async switchAccount(): Promise<void> {
    await this.store.logout();
  }
}
