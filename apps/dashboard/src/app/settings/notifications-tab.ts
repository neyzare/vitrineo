import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  FOLLOW_UP_DELAYS_MINUTES,
  hasFeature,
  type NotificationPreferences,
  PLAN_DETAILS,
  type PlanFeature,
  planFor,
} from '@weboria/shared-types';
import { Badge, Card, Select, Toggle } from '@weboria/ui';
import { SiteContext } from '../core/site/site-context';
import { SettingRow } from './setting-row';
import { SettingsState } from './settings-state';

type BooleanPreference = {
  [K in keyof NotificationPreferences]: NotificationPreferences[K] extends boolean ? K : never;
}[keyof NotificationPreferences];

interface ToggleRow {
  key: BooleanPreference;
  label: string;
  description: string;
  /** Fonctionnalité de formule nécessaire. */
  feature?: PlanFeature;
  /** Pas encore disponible (application mobile). */
  soon?: boolean;
}

const ON_LEAD: readonly ToggleRow[] = [
  {
    key: 'emailOnLead',
    label: 'E-mail à chaque nouvelle demande',
    description: 'Avec le message du prospect et un bouton pour l’appeler.',
  },
  {
    key: 'smsOnUrgentLead',
    label: 'SMS pour les demandes urgentes',
    description: 'Quand le prospect coche « urgent » ou écrit hors horaires.',
    feature: 'smsAlerts',
  },
  {
    key: 'pushOnLead',
    label: 'Notification sur l’application mobile',
    description: 'Instantanée, même quand l’application est fermée.',
    soon: true,
  },
];

const DIGESTS: readonly ToggleRow[] = [
  {
    key: 'weeklyDigest',
    label: 'Récap hebdomadaire',
    description: 'Chaque lundi à 8h : demandes, appels et visites de la semaine.',
  },
  {
    key: 'monthlyReport',
    label: 'Rapport mensuel IA',
    description: 'Le 1er du mois : bilan complet et conseils concrets pour votre site.',
    feature: 'advice',
  },
  {
    key: 'adHocAdvice',
    label: 'Conseils ponctuels',
    description: 'Quand l’IA repère une opportunité : nouvelle recherche fréquente, avis négatif…',
    feature: 'advice',
  },
];

/** « Après 30 minutes », « Après 2 heures », « Après 24 heures ». */
export function followUpLabel(minutes: number): string {
  if (minutes < 60) return `Après ${minutes} minutes`;
  const hours = minutes / 60;
  return `Après ${hours} heure${hours > 1 ? 's' : ''}`;
}

/** Onglet Notifications (maquette AppParametres) : chaque interrupteur s'enregistre aussitôt. */
@Component({
  selector: 'vt-notifications-tab',
  imports: [NgTemplateOutlet, RouterLink, Badge, Card, Select, SettingRow, Toggle],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-[22px]' },
  template: `
    @if (state.settings(); as settings) {
      <vt-card
        title="Quand une demande arrive"
        subtitle="Choisissez comment être prévenu."
        class="gap-0"
      >
        @for (row of onLead; track row.key) {
          <ng-container *ngTemplateOutlet="toggleRow; context: { $implicit: row }" />
        }
        <vt-setting-row
          #followUp="vtSettingRow"
          label="Relance si une demande reste sans réponse"
          description="Weboria vous relance après le délai choisi."
        >
          <select
            vtSelect
            class="h-11 w-[150px] lg:h-[38px]"
            aria-label="Délai de relance"
            [value]="settings.notifications.followUpDelayMinutes"
            [disabled]="!settings.notifications.followUpReminder"
            (change)="setDelay($event)"
          >
            @for (delay of delays; track delay) {
              <option
                [value]="delay"
                [selected]="delay === settings.notifications.followUpDelayMinutes"
              >
                {{ delayLabel(delay) }}
              </option>
            }
          </select>
          <vt-toggle
            [aria-labelledby]="followUp.labelId"
            [aria-describedby]="followUp.hintId"
            [checked]="settings.notifications.followUpReminder"
            (checkedChange)="state.setPreference('followUpReminder', $event)"
          />
        </vt-setting-row>
      </vt-card>

      <vt-card title="Récapitulatifs" class="gap-0">
        @for (row of digests; track row.key) {
          <ng-container *ngTemplateOutlet="toggleRow; context: { $implicit: row }" />
        }
      </vt-card>
    }

    <ng-template #toggleRow let-row>
      <vt-setting-row #line="vtSettingRow" [label]="row.label" [description]="row.description">
        @if (row.soon) {
          <span rowNote class="mt-1 block"><vt-badge>Bientôt disponible</vt-badge></span>
        } @else if (locked(row)) {
          <span rowNote class="mt-1 block">
            Disponible avec la formule {{ requiredPlan(row) }}.
            <a routerLink="/abonnement" class="font-semibold text-primary hover:text-primary-dark"
              >Voir les formules</a
            >
          </span>
        }
        <vt-toggle
          [aria-labelledby]="line.labelId"
          [aria-describedby]="line.hintId"
          [checked]="!locked(row) && preference(row.key)"
          [disabled]="locked(row)"
          (checkedChange)="state.setPreference(row.key, $event)"
        />
      </vt-setting-row>
    </ng-template>
  `,
})
export class NotificationsTab {
  protected readonly state = inject(SettingsState);
  private readonly site = inject(SiteContext);

  protected readonly onLead = ON_LEAD;
  protected readonly digests = DIGESTS;
  protected readonly delays = FOLLOW_UP_DELAYS_MINUTES;
  protected readonly delayLabel = followUpLabel;

  private readonly plan = computed(() => this.site.layout.value()?.plan ?? null);

  protected preference(key: BooleanPreference): boolean {
    return this.state.settings()?.notifications[key] ?? false;
  }

  protected locked(row: ToggleRow): boolean {
    return row.feature ? !hasFeature(this.plan(), row.feature) : false;
  }

  protected requiredPlan(row: ToggleRow): string {
    return row.feature ? PLAN_DETAILS[planFor(row.feature)].label : '';
  }

  protected setDelay(event: Event): void {
    const minutes = Number((event.target as HTMLSelectElement).value);
    void this.state.setPreference('followUpDelayMinutes', minutes);
  }
}
