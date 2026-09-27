import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import { Avatar } from '../avatar/avatar';
import { Badge } from '../badge/badge';
import { Button } from '../button/button';

/**
 * Demande à traiter (maquette Accueil, bloc « À traiter ») : avatar, nom, demande, heure,
 * urgence, source, et les actions « Voir » (lien interne) et « Appeler » (lien `tel:`,
 * seulement si le prospect a laissé un numéro).
 */
@Component({
  selector: 'vt-lead-row',
  imports: [RouterLink, NgIcon, Avatar, Badge, Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-3 rounded-tile border border-line bg-surface p-3.5' },
  template: `
    <div class="flex items-center gap-3">
      <vt-avatar [name]="name()" size="lg" [color]="avatarColor()" />
      <div class="flex min-w-0 flex-1 flex-col gap-0.5">
        <span class="truncate text-sm font-semibold text-ink">{{ name() }}</span>
        <span class="line-clamp-2 text-[13px] text-ink-2">{{ subject() }}</span>
      </div>
      <div class="flex flex-col items-end gap-1">
        <span class="text-xs whitespace-nowrap text-faint">{{ receivedLabel() }}</span>
        @if (urgent()) {
          <vt-badge tone="red">Urgent</vt-badge>
        }
      </div>
    </div>
    <div class="flex items-center gap-2">
      @if (sourceLabel()) {
        <vt-badge>{{ sourceLabel() }}</vt-badge>
      }
      <span class="flex-1"></span>
      @if (viewLink(); as link) {
        <a vtButton variant="secondary" size="sm" [routerLink]="link">
          Voir<span class="sr-only"> la demande de {{ name() }}</span>
        </a>
      }
      @if (telHref(); as href) {
        <a vtButton size="sm" [href]="href">
          <ng-icon name="lucidePhone" size="16" aria-hidden="true" />
          Appeler<span class="sr-only"> {{ name() }}</span>
        </a>
      }
    </div>
  `,
})
export class LeadRow {
  readonly name = input.required<string>();
  readonly subject = input.required<string>();
  readonly receivedLabel = input.required<string>();
  readonly sourceLabel = input<string>();
  readonly urgent = input(false, { transform: booleanAttribute });
  readonly avatarColor = input<string>();
  /** Numéro du prospect ; sans numéro, pas de bouton « Appeler ». */
  readonly phone = input<string | null>();
  /** Lien interne vers la fiche (`routerLink`). */
  readonly viewLink = input<string | readonly unknown[]>();

  /** Lien `tel:` : « 06 39 98 00 01 » → « tel:0639980001 », « +33 (0)6 12… » → « tel:+33612… ». */
  protected readonly telHref = computed(() => telHref(this.phone()));
}

/** Numéro composable : chiffres seulement, « + » international gardé en tête, « (0) » retiré. */
export function telHref(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const international = phone.trim().startsWith('+');
  const digits = phone.replace(/\(0\)/g, '').replace(/\D/g, '');
  if (!digits) return null;
  return `tel:${international ? '+' : ''}${digits}`;
}
