import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { NgIcon } from '@ng-icons/core';
import {
  MAX_SITE_MEMBERS,
  SITE_MEMBER_ROLES,
  SITE_ROLE_DESCRIPTIONS,
  SITE_ROLE_LABELS,
  type SiteInvitationItem,
  type SiteMemberItem,
  type SiteMemberRole,
  type SiteMembersResponse,
} from '@vitrio/shared-types';
import { Avatar, Badge, Button, Card, Field, Select, TextInput } from '@vitrio/ui';
import { frenchDate } from '../billing/billing-page';
import { apiErrorMessage } from '../core/http-errors';
import { SiteContext } from '../core/site/site-context';
import { SettingsApi } from './settings-api';

/**
 * Onglet Accès : qui peut ouvrir l'espace du site, invitations en attente, invitation d'un
 * collaborateur par e-mail (le lien d'acceptation est envoyé par le serveur).
 */
@Component({
  selector: 'vt-access-tab',
  imports: [ReactiveFormsModule, NgIcon, Avatar, Badge, Button, Card, Field, Select, TextInput],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-[22px]' },
  template: `
    <div aria-live="polite" class="contents">
      @if (error()) {
        <p
          class="rounded-field bg-danger-soft px-3.5 py-2.5 text-[13px] font-medium text-danger-ink"
        >
          {{ error() }}
        </p>
      }
      @if (notice()) {
        <p
          class="rounded-card border border-primary-border bg-primary-soft px-4 py-3 text-sm text-primary-dark"
        >
          {{ notice() }}
        </p>
      }
    </div>

    <vt-card
      title="Inviter un collaborateur"
      subtitle="Il reçoit un e-mail avec un lien pour rejoindre votre espace."
    >
      <form
        class="flex flex-col gap-3.5 lg:flex-row lg:items-start"
        [formGroup]="form"
        (ngSubmit)="invite()"
        novalidate
      >
        <vt-field
          #email="vtField"
          class="flex-1"
          label="Adresse e-mail"
          controlId="invite-email"
          [error]="emailError() ?? undefined"
        >
          <input
            vtInput
            id="invite-email"
            type="email"
            autocomplete="off"
            formControlName="email"
            [attr.aria-describedby]="email.describedBy()"
            [attr.aria-invalid]="emailError() ? true : null"
          />
        </vt-field>
        <vt-field
          #role="vtField"
          class="lg:w-[220px]"
          label="Rôle"
          controlId="invite-role"
          [hint]="roleHint()"
        >
          <select
            vtSelect
            id="invite-role"
            formControlName="role"
            [attr.aria-describedby]="role.describedBy()"
          >
            @for (option of roles; track option) {
              <option [value]="option">{{ roleLabels[option] }}</option>
            }
          </select>
        </vt-field>
        <button
          vtButton
          type="submit"
          class="h-11 lg:mt-[22px]"
          [attr.aria-disabled]="pending() || null"
        >
          <ng-icon name="lucideMail" size="16" />
          Inviter
        </button>
      </form>
    </vt-card>

    <vt-card [title]="'Accès à votre espace'" [subtitle]="countLabel()" flush>
      @if (data(); as data) {
        <ul class="mt-3 flex flex-col">
          @for (member of data.members; track member.userId) {
            <li class="flex flex-wrap items-center gap-3 border-t border-line-soft px-5 py-3">
              <vt-avatar
                [name]="fullName(member)"
                size="sm"
                [color]="member.isMe ? 'bg-ink-2' : undefined"
              />
              <span class="flex min-w-0 flex-1 flex-col gap-0.5">
                <span class="text-sm font-semibold text-ink">
                  {{ fullName(member) }}
                  @if (member.isMe) {
                    <span class="font-normal text-muted">(vous)</span>
                  }
                </span>
                <span class="truncate text-[13px] text-muted">{{ member.email }}</span>
              </span>
              <vt-badge [tone]="member.role === 'OWNER' ? 'green' : 'blue'">
                {{ roleLabels[member.role] }}
              </vt-badge>
              @if (!member.isMe) {
                <button
                  vtButton
                  variant="ghost"
                  size="icon-sm"
                  [attr.aria-label]="'Retirer l’accès de ' + fullName(member)"
                  [attr.aria-disabled]="busy() === member.userId || null"
                  (click)="remove(member)"
                >
                  <ng-icon name="lucideTrash2" size="16" />
                </button>
              }
            </li>
          }
          @for (invitation of data.invitations; track invitation.id) {
            <li class="flex flex-wrap items-center gap-3 border-t border-line-soft px-5 py-3">
              <span
                class="flex size-8 shrink-0 items-center justify-center rounded-full bg-line-soft text-muted"
                aria-hidden="true"
              >
                <ng-icon name="lucideMail" size="15" />
              </span>
              <span class="flex min-w-0 flex-1 flex-col gap-0.5">
                <span class="truncate text-sm font-semibold text-ink">{{ invitation.email }}</span>
                <span class="text-[13px] text-muted">
                  Invitation envoyée, valable jusqu’au {{ until(invitation) }}
                </span>
              </span>
              <vt-badge tone="amber">{{ roleLabels[invitation.role] }} invité</vt-badge>
              <button
                vtButton
                variant="ghost"
                size="sm"
                [attr.aria-label]="'Annuler l’invitation de ' + invitation.email"
                [attr.aria-disabled]="busy() === invitation.id || null"
                (click)="revoke(invitation)"
              >
                Annuler
              </button>
            </li>
          }
        </ul>
      } @else if (loadError()) {
        <p class="px-5 pt-3 pb-5 text-sm text-muted">{{ loadError() }}</p>
      } @else {
        <p class="px-5 pt-3 pb-5 text-sm text-muted">Chargement…</p>
      }
    </vt-card>
  `,
})
export class AccessTab {
  private readonly api = inject(SettingsApi);
  private readonly site = inject(SiteContext);

  protected readonly roles = SITE_MEMBER_ROLES;
  protected readonly roleLabels = SITE_ROLE_LABELS;
  protected readonly data = signal<SiteMembersResponse | null>(null);
  protected readonly loadError = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);
  protected readonly emailError = signal<string | null>(null);
  protected readonly pending = signal(false);
  protected readonly busy = signal<string | null>(null);

  protected readonly form = inject(NonNullableFormBuilder).group({
    email: ['', [Validators.required, Validators.email]],
    role: ['EDITOR' as SiteMemberRole],
  });
  private readonly role = toSignal(this.form.controls.role.valueChanges, {
    initialValue: 'EDITOR' as SiteMemberRole,
  });

  constructor() {
    void this.load();
  }

  protected roleHint(): string {
    return SITE_ROLE_DESCRIPTIONS[this.role()];
  }

  protected countLabel(): string {
    const data = this.data();
    if (!data) return '';
    const used = data.members.length + data.invitations.length;
    return `${used} accès sur ${MAX_SITE_MEMBERS}, invitations en attente comprises.`;
  }

  protected fullName(member: SiteMemberItem): string {
    return `${member.firstName} ${member.lastName}`.trim() || member.email;
  }

  protected until(invitation: SiteInvitationItem): string {
    return frenchDate(new Date(invitation.expiresAt), 'long', 'if-other');
  }

  async load(): Promise<void> {
    const siteId = this.site.siteId();
    if (!siteId) return;
    try {
      this.data.set(await this.api.members(siteId));
    } catch (error) {
      this.loadError.set(apiErrorMessage(error, 'Impossible de charger les accès.'));
    }
  }

  protected async invite(): Promise<void> {
    const siteId = this.site.siteId();
    if (!siteId || this.pending()) return;
    if (this.form.invalid) {
      this.emailError.set('Saisissez une adresse e-mail valide.');
      return;
    }
    this.pending.set(true);
    this.emailError.set(null);
    this.error.set(null);
    this.notice.set(null);
    try {
      const invitation = await this.api.invite(siteId, this.form.getRawValue());
      this.notice.set(`Invitation envoyée à ${invitation.email}.`);
      this.form.reset({ email: '', role: 'EDITOR' });
      await this.load();
    } catch (error) {
      this.emailError.set(apiErrorMessage(error, 'Invitation impossible. Réessayez.'));
    } finally {
      this.pending.set(false);
    }
  }

  protected async revoke(invitation: SiteInvitationItem): Promise<void> {
    await this.mutate(invitation.id, (siteId) => this.api.revokeInvitation(siteId, invitation.id));
  }

  protected async remove(member: SiteMemberItem): Promise<void> {
    if (!confirm(`Retirer l’accès de ${this.fullName(member)} à votre espace ?`)) return;
    await this.mutate(member.userId, (siteId) => this.api.removeMember(siteId, member.userId));
  }

  private async mutate(id: string, action: (siteId: string) => Promise<void>): Promise<void> {
    const siteId = this.site.siteId();
    if (!siteId || this.busy()) return;
    this.busy.set(id);
    this.error.set(null);
    this.notice.set(null);
    try {
      await action(siteId);
      await this.load();
    } catch (error) {
      this.error.set(apiErrorMessage(error, 'Modification impossible. Réessayez.'));
    } finally {
      this.busy.set(null);
    }
  }
}
