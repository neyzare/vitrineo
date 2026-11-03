import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import { adviceLink } from '../advice/advice-actions';
import {
  type DashboardAdvice,
  parseAdviceAction,
  type Funnel,
  leadSourceLabel,
  type PendingLead,
  type SourceShare,
  type TopSearch,
  TRAFFIC_SOURCE_LABELS,
  type TrafficSource,
} from '@weboria/shared-types';
import {
  Avatar,
  Badge,
  Button,
  Card,
  LeadRow,
  ProgressBar,
  StatusBadge,
  type Tone,
} from '@weboria/ui';
import {
  formatDecimal,
  formatInteger,
  formatReceivedAt,
  formatReceivedShort,
} from '../core/format';

/** Lien vers la fiche d'un prospect (écran Prospects, étape 05). */
export function leadLink(id: string): readonly unknown[] {
  return ['/prospects', id];
}

/** Bloc « À traiter » (bureau) : demandes au statut Nouveau, avec Voir et Appeler. */
@Component({
  selector: 'vt-pending-card',
  imports: [RouterLink, Badge, Button, Card, LeadRow],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <vt-card class="h-full gap-3" title="À traiter">
      @if (total()) {
        <vt-badge cardActions tone="red">{{ countLabel() }}</vt-badge>
      }
      @for (lead of leads(); track lead.id) {
        <vt-lead-row
          [name]="lead.name"
          [subject]="lead.subject"
          [receivedLabel]="received(lead)"
          [sourceLabel]="source(lead)"
          [urgent]="lead.isUrgent"
          [phone]="lead.phone"
          [viewLink]="link(lead)"
        />
      } @empty {
        <p class="rounded-tile bg-background px-4 py-6 text-center text-sm text-muted">
          Aucune demande en attente. Bravo, tout est traité.
        </p>
      }
      <a vtButton variant="ghost" size="sm" routerLink="/prospects">Voir tous les prospects</a>
    </vt-card>
  `,
})
export class PendingCard {
  readonly leads = input.required<readonly PendingLead[]>();
  readonly total = input.required<number>();

  protected readonly countLabel = computed(() =>
    this.total() > 1 ? `${this.total()} nouvelles` : `${this.total()} nouvelle`,
  );

  protected received(lead: PendingLead): string {
    return formatReceivedAt(lead.receivedAt);
  }

  protected source(lead: PendingLead): string {
    return leadSourceLabel(lead.channel, lead.trafficSource);
  }

  protected link(lead: PendingLead): readonly unknown[] {
    return leadLink(lead.id);
  }
}

/** Liste compacte des demandes (mobile, maquette MobileAccueil). */
@Component({
  selector: 'vt-pending-list-mobile',
  imports: [RouterLink, Avatar, StatusBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-2.5' },
  template: `
    @for (lead of leads(); track lead.id) {
      <a
        class="flex items-center gap-3 rounded-card border border-line bg-surface p-3 text-ink"
        [routerLink]="link(lead)"
      >
        <vt-avatar [name]="lead.name" size="xl" />
        <span class="flex min-w-0 flex-1 flex-col gap-[3px]">
          <span class="flex items-center justify-between gap-2">
            <span class="truncate text-[15px] font-semibold">{{ lead.name }}</span>
            <span class="shrink-0 text-xs text-faint">{{ received(lead) }}</span>
          </span>
          <span class="truncate text-[13px] text-muted">{{ lead.subject }}</span>
          <span><vt-status-badge status="NEW" /></span>
        </span>
      </a>
    } @empty {
      <p
        class="rounded-card border border-line bg-surface px-4 py-6 text-center text-sm text-muted"
      >
        Aucune demande en attente.
      </p>
    }
  `,
})
export class PendingListMobile {
  readonly leads = input.required<readonly PendingLead[]>();

  protected received(lead: PendingLead): string {
    return formatReceivedShort(lead.receivedAt);
  }

  protected link(lead: PendingLead): readonly unknown[] {
    return leadLink(lead.id);
  }
}

const SOURCE_TONES: Readonly<Record<TrafficSource, Tone>> = {
  GOOGLE_SEARCH: 'green',
  GOOGLE_MAPS: 'blue',
  DIRECT: 'violet',
  SOCIAL: 'amber',
  OTHER: 'neutral',
};

/** « D'où viennent vos visiteurs ». */
@Component({
  selector: 'vt-sources-card',
  imports: [Card, ProgressBar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <vt-card class="h-full" title="D’où viennent vos visiteurs">
      @for (source of sources(); track source.source) {
        <div class="flex flex-col gap-1.5">
          <div class="flex justify-between text-[13px]">
            <span class="text-ink-2">{{ label(source) }}</span>
            <span class="font-semibold text-ink">{{ source.share }} %</span>
          </div>
          <vt-progress-bar
            [value]="source.share"
            [max]="scale()"
            [tone]="tone(source)"
            [aria-label]="label(source) + ' : ' + source.share + ' % des visites'"
          />
        </div>
      } @empty {
        <p class="text-sm text-muted">Pas encore de visites sur cette période.</p>
      }
    </vt-card>
  `,
})
export class SourcesCard {
  readonly sources = input.required<readonly SourceShare[]>();

  /** La première source occupe presque toute la largeur (maquette). */
  protected readonly scale = computed(
    () => Math.max(1, ...this.sources().map((source) => source.share)) / 0.96,
  );

  protected label(source: SourceShare): string {
    return TRAFFIC_SOURCE_LABELS[source.source];
  }

  protected tone(source: SourceShare): Tone {
    return SOURCE_TONES[source.source];
  }
}

/** « Ce que les gens tapent sur Google » (Search Console). */
@Component({
  selector: 'vt-searches-card',
  imports: [Card],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <vt-card class="h-full gap-1" title="Ce que les gens tapent sur Google">
      @if (searches().length) {
        <table class="w-full text-left">
          <caption class="sr-only">
            Recherches Google qui mènent à votre site
          </caption>
          <thead>
            <tr class="text-xs font-semibold text-faint">
              <th scope="col" class="pt-3 pb-1.5 font-semibold">Recherche</th>
              <th scope="col" class="w-[50px] pt-3 pb-1.5 text-right font-semibold">Clics</th>
              <th scope="col" class="w-[62px] pt-3 pb-1.5 text-right font-semibold">Position</th>
            </tr>
          </thead>
          <tbody>
            @for (search of searches(); track search.query) {
              <tr class="border-b border-line-soft text-[13px]">
                <td class="py-[9px] text-ink-2">{{ search.query }}</td>
                <td class="py-[9px] text-right font-semibold text-ink">
                  {{ integer(search.clicks) }}
                </td>
                <td class="py-[9px] text-right text-muted">{{ decimal(search.position) }}</td>
              </tr>
            }
          </tbody>
        </table>
      } @else {
        <p class="pt-2 text-sm text-muted">
          Les recherches apparaîtront une fois Google Search Console relié à votre site.
        </p>
      }
    </vt-card>
  `,
})
export class SearchesCard {
  readonly searches = input.required<readonly TopSearch[]>();
  protected readonly integer = formatInteger;
  protected readonly decimal = formatDecimal;
}

/** « Ce que votre site vous rapporte » : entonnoir sur 3 mois. */
@Component({
  selector: 'vt-funnel-card',
  imports: [Card],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <vt-card class="h-full" title="Ce que votre site vous rapporte">
      <div class="flex items-end gap-2.5">
        <span
          class="font-display text-[52px] leading-none font-extrabold tracking-[-0.02em] text-primary"
          >{{ funnel().won }}</span
        >
        <span class="pb-1.5 text-sm text-muted"
          >{{ funnel().won > 1 ? 'clients gagnés' : 'client gagné' }} ces 3 derniers mois</span
        >
      </div>
      <dl class="flex flex-col gap-3.5">
        @for (step of steps(); track step.label) {
          <div class="flex items-center gap-2.5">
            <dt class="w-24 shrink-0 text-[13px] text-muted">{{ step.label }}</dt>
            <dd
              class="flex h-7 min-w-9 items-center rounded-[6px] px-2.5 text-[13px] font-bold"
              [class]="step.color"
              [style.width.%]="step.width"
            >
              {{ step.value }}
            </dd>
          </div>
        }
      </dl>
    </vt-card>
  `,
})
export class FunnelCard {
  readonly funnel = input.required<Funnel>();

  protected readonly steps = computed(() => {
    const funnel = this.funnel();
    const max = Math.max(1, funnel.leads);
    const width = (value: number) => Math.max(18, Math.round((value / max) * 88));
    return [
      {
        label: 'Demandes',
        value: funnel.leads,
        width: width(funnel.leads),
        color: 'bg-funnel-1 text-ink',
      },
      {
        label: 'Rappelés',
        value: funnel.contacted,
        width: width(funnel.contacted),
        color: 'bg-funnel-2 text-ink',
      },
      {
        label: 'Devis envoyés',
        value: funnel.quoted,
        width: width(funnel.quoted),
        color: 'bg-funnel-3 text-surface',
      },
      {
        label: 'Gagnés',
        value: funnel.won,
        width: width(funnel.won),
        color: 'bg-primary-dark text-surface',
      },
    ];
  });
}

/** « Conseil du mois », généré par l'IA (étape 13). */
@Component({
  selector: 'vt-advice-banner',
  imports: [RouterLink, NgIcon, Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class:
      'flex flex-col gap-4 rounded-block bg-primary-dark px-6 py-[22px] sm:flex-row sm:items-center sm:gap-[18px]',
  },
  template: `
    <span
      class="flex size-11 shrink-0 items-center justify-center rounded-tile bg-mint text-mint-ink"
      aria-hidden="true"
    >
      <ng-icon name="lucideSparkles" size="22" />
    </span>
    <div class="flex flex-1 flex-col gap-1.5">
      <div class="flex flex-wrap items-center gap-2">
        <h2 class="text-[15px] font-semibold text-surface">Conseil du mois</h2>
        <span class="rounded-full bg-mint px-[9px] py-[3px] text-xs font-semibold text-mint-ink"
          >Généré par IA</span
        >
      </div>
      <p class="text-sm leading-normal text-mint-soft">{{ advice().body }}</p>
    </div>
    <div class="flex shrink-0 gap-2">
      <button
        vtButton
        variant="ghost"
        class="text-mint hover:bg-surface/10 hover:text-mint"
        (click)="later.emit()"
      >
        Plus tard
      </button>
      <a vtButton variant="white" [routerLink]="actionLink()">{{ actionLabel() }}</a>
    </div>
  `,
})
export class AdviceBanner {
  readonly advice = input.required<DashboardAdvice>();
  readonly later = output<void>();

  /** Même bouton que l'écran Conseils IA, sinon l'écran des conseils. */
  private readonly action = computed(() => adviceLink(parseAdviceAction(this.advice().action)));
  protected readonly actionLink = computed(() => this.action()?.link ?? '/conseils');
  protected readonly actionLabel = computed(() => this.action()?.label ?? 'Voir le conseil');
}
