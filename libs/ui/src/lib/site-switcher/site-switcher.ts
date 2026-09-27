import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { NgIcon } from '@ng-icons/core';
import { Avatar } from '../avatar/avatar';

export interface SiteOption {
  id: string;
  name: string;
  /** Domaine affiché sous le nom (domaine principal, sinon sous-domaine). */
  domain: string | null;
  online: boolean;
}

/**
 * Carte du site courant en haut de la sidebar (maquettes App*). Avec plusieurs sites, un
 * `<select>` natif transparent la recouvre : clavier, lecteurs d'écran et mobile gérés par le
 * navigateur, sans changer l'apparence. `[(value)]` : identifiant du site actif.
 */
@Component({
  selector: 'vt-site-switcher',
  imports: [Avatar, NgIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class:
      'relative flex items-center gap-2.5 rounded-tile bg-panel p-3 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary',
  },
  template: `
    @if (current(); as site) {
      <vt-avatar [name]="site.name" color="bg-avatar-amber" />
      <span class="flex min-w-0 flex-1 flex-col gap-0.5">
        <span class="truncate text-[13px] font-semibold text-ink">{{ site.name }}</span>
        @if (site.domain) {
          <span class="flex items-center gap-1.5 text-xs text-faint">
            <span
              class="size-[7px] shrink-0 rounded-full"
              [class.bg-success]="site.online"
              [class.bg-status-lost]="!site.online"
              aria-hidden="true"
            ></span>
            <span class="truncate">{{ site.domain }}</span>
            <span class="sr-only">{{ site.online ? '(en ligne)' : '(hors ligne)' }}</span>
          </span>
        }
      </span>
      @if (sites().length > 1) {
        <ng-icon
          name="lucideChevronDown"
          size="16"
          class="shrink-0 text-faint"
          aria-hidden="true"
        />
        <select
          class="absolute inset-0 size-full cursor-pointer opacity-0"
          aria-label="Site actif"
          (change)="onChange($event)"
        >
          @for (option of sites(); track option.id) {
            <option [value]="option.id" [selected]="option.id === site.id">
              {{ option.name }}
            </option>
          }
        </select>
      }
    }
  `,
})
export class SiteSwitcher {
  readonly sites = input.required<readonly SiteOption[]>();
  readonly value = model<string | null>(null);

  protected readonly current = computed(
    () => this.sites().find((site) => site.id === this.value()) ?? this.sites()[0] ?? null,
  );

  protected onChange(event: Event): void {
    this.value.set((event.target as HTMLSelectElement).value);
  }
}
