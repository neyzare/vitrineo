import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import type { SidebarNavItem } from '../sidebar/sidebar';

/**
 * Barre d'onglets en bas de l'écran sur mobile (maquette MobileAccueil) : quatre liens et
 * « Plus », qui ouvre le menu complet. Tenir compte de la zone sûre des iPhone.
 */
@Component({
  selector: 'vt-bottom-nav',
  imports: [RouterLink, RouterLinkActive, NgIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <nav
      class="flex justify-around border-t border-line bg-surface px-2 pt-2 pb-[max(20px,env(safe-area-inset-bottom))]"
      [attr.aria-label]="label()"
    >
      @for (item of items(); track item.link) {
        <a
          class="relative flex min-h-11 min-w-[60px] flex-col items-center gap-[3px] p-1 text-[11px] font-semibold text-faint aria-[current=page]:text-primary"
          [routerLink]="item.link"
          routerLinkActive
          [routerLinkActiveOptions]="{ exact: item.exact ?? false }"
          ariaCurrentWhenActive="page"
        >
          <ng-icon [name]="item.icon" size="22" aria-hidden="true" />
          {{ item.label }}
          @if (item.badge) {
            <span
              class="absolute -top-0.5 right-2 rounded-full bg-badge-red px-[5px] text-[10px] font-semibold text-badge-red-ink"
            >
              {{ item.badge }}<span class="sr-only"> {{ item.badgeLabel ?? 'en attente' }}</span>
            </span>
          }
        </a>
      }
      <button
        type="button"
        class="flex min-h-11 min-w-[60px] cursor-pointer flex-col items-center gap-[3px] p-1 text-[11px] font-semibold text-faint"
        [attr.aria-expanded]="moreExpanded()"
        (click)="more.emit()"
      >
        <ng-icon name="lucideEllipsisVertical" size="22" aria-hidden="true" />
        Plus
      </button>
    </nav>
  `,
})
export class BottomNav {
  readonly items = input.required<readonly SidebarNavItem[]>();
  readonly label = input('Navigation');
  readonly moreExpanded = input(false);
  readonly more = output<void>();
}
