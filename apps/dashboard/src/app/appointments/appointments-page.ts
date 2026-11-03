import { HttpClient } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import {
  APPOINTMENT_OPTIONS,
  type AppointmentSettings,
  appointmentSettingsSchema,
  WEEK_DAYS,
  type WeekDay,
} from '@weboria/site-schema';
import { type AppointmentItem, type AppointmentsResponse, hasFeature } from '@weboria/shared-types';
import { Badge, Button, Card, EmptyState, PageHeader, Select, Skeleton, Toggle } from '@weboria/ui';
import { firstValueFrom } from 'rxjs';
import { apiErrorMessage } from '../core/http-errors';
import { SiteContext } from '../core/site/site-context';

type Slot = AppointmentSettings['hours'][number];

const DAYS: Readonly<Record<WeekDay, { short: string; long: string }>> = {
  MONDAY: { short: 'L', long: 'lundi' },
  TUESDAY: { short: 'M', long: 'mardi' },
  WEDNESDAY: { short: 'M', long: 'mercredi' },
  THURSDAY: { short: 'J', long: 'jeudi' },
  FRIDAY: { short: 'V', long: 'vendredi' },
  SATURDAY: { short: 'S', long: 'samedi' },
  SUNDAY: { short: 'D', long: 'dimanche' },
};

const DAY_TITLE = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'Europe/Paris',
});
const TIME = new Intl.DateTimeFormat('fr-FR', {
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'Europe/Paris',
});
const DAY_KEY = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris' });

const minutesLabel = (value: number) =>
  value < 60 ? `${value} min` : `${Math.floor(value / 60)} h${value % 60 ? ` ${value % 60}` : ''}`;

/**
 * Rendez-vous (Premium) : réglages de la réservation en ligne (ouverture, durée, plages de la
 * semaine) et rendez-vous à venir, annulables. Chaque réservation est aussi un prospect.
 */
@Component({
  selector: 'vt-appointments-page',
  imports: [
    NgIcon,
    RouterLink,
    Badge,
    Button,
    Card,
    EmptyState,
    PageHeader,
    Select,
    Skeleton,
    Toggle,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-[22px]' },
  template: `
    <vt-page-header
      title="Rendez-vous"
      subtitle="Vos clients réservent en ligne sur votre site, aux créneaux que vous choisissez."
    />

    @if (loadError(); as message) {
      <vt-card>
        <vt-empty-state icon="lucideTriangleAlert" [title]="message">
          <button vtButton variant="secondary" size="sm" (click)="load()">Réessayer</button>
        </vt-empty-state>
      </vt-card>
    } @else if (!settings()) {
      <vt-skeleton class="h-96 rounded-card" />
    } @else {
      <div class="flex flex-col gap-5 lg:flex-row lg:items-start">
        <vt-card title="Réglages" class="gap-4 lg:w-[380px] lg:shrink-0">
          @if (settings(); as current) {
            <div class="flex items-center justify-between gap-3">
              <span class="flex flex-col">
                <span id="rdv-ouvert" class="text-sm font-semibold">Réservation en ligne</span>
                <span class="text-xs text-muted">{{
                  current.enabled ? 'Ouverte sur votre site' : 'Fermée'
                }}</span>
              </span>
              <vt-toggle
                aria-labelledby="rdv-ouvert"
                [checked]="current.enabled"
                (checkedChange)="patch({ enabled: $event })"
              />
            </div>

            <div class="grid grid-cols-2 gap-3">
              @for (option of selects; track option.key) {
                <label class="flex flex-col gap-1.5 text-[13px] font-semibold text-ink-2">
                  {{ option.label }}
                  <select vtSelect (change)="setNumber(option.key, $event)">
                    @for (value of option.values; track value) {
                      <option [value]="value" [selected]="current[option.key] === value">
                        {{ option.format(value) }}
                      </option>
                    }
                  </select>
                </label>
              }
            </div>

            <fieldset class="flex flex-col gap-2.5">
              <legend class="mb-1.5 text-[13px] font-semibold text-ink-2">
                Plages de réservation
              </legend>
              @for (slot of current.hours; track $index; let i = $index) {
                <div class="flex flex-col gap-2 rounded-tile border border-line p-3">
                  <div
                    class="flex flex-wrap gap-1"
                    role="group"
                    [attr.aria-label]="'Jours de la plage ' + (i + 1)"
                  >
                    @for (day of days; track day) {
                      <button
                        type="button"
                        class="size-8 cursor-pointer rounded-full border text-xs font-semibold max-lg:size-11"
                        [class.border-ink]="slot.days.includes(day)"
                        [class.bg-ink]="slot.days.includes(day)"
                        [class.text-surface]="slot.days.includes(day)"
                        [class.border-field-border]="!slot.days.includes(day)"
                        [class.text-ink-2]="!slot.days.includes(day)"
                        [attr.aria-pressed]="slot.days.includes(day)"
                        [attr.aria-label]="dayLabel(day)"
                        (click)="toggleDay(i, day)"
                      >
                        {{ dayShort(day) }}
                      </button>
                    }
                  </div>
                  <div class="flex items-center gap-2 text-sm">
                    <input
                      type="time"
                      step="900"
                      class="h-10 rounded-field border border-field-border px-2"
                      [attr.aria-label]="'Début de la plage ' + (i + 1)"
                      [value]="slot.opens"
                      (change)="patchSlot(i, { opens: value($event) })"
                    />
                    à
                    <input
                      type="time"
                      step="900"
                      class="h-10 rounded-field border border-field-border px-2"
                      [attr.aria-label]="'Fin de la plage ' + (i + 1)"
                      [value]="slot.closes"
                      (change)="patchSlot(i, { closes: value($event) })"
                    />
                    <span class="flex-1"></span>
                    <button
                      vtButton
                      variant="ghost"
                      size="sm"
                      [attr.aria-label]="'Supprimer la plage ' + (i + 1)"
                      (click)="removeSlot(i)"
                    >
                      <ng-icon name="lucideTrash2" size="16" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              }
              <button vtButton variant="ghost" size="sm" class="self-start" (click)="addSlot()">
                <ng-icon name="lucidePlus" size="16" aria-hidden="true" />Ajouter une plage
              </button>
            </fieldset>

            <div aria-live="polite" class="contents">
              @if (formError(); as message) {
                <p
                  class="rounded-field bg-danger-soft px-3.5 py-2.5 text-[13px] font-medium text-danger-ink"
                >
                  {{ message }}
                </p>
              }
              @if (saved()) {
                <p
                  class="rounded-field bg-primary-soft px-3.5 py-2.5 text-[13px] font-medium text-primary-dark"
                >
                  Réglages enregistrés.
                </p>
              }
            </div>
            <button vtButton [disabled]="saving()" (click)="save()">
              {{ saving() ? 'Enregistrement…' : 'Enregistrer les réglages' }}
            </button>
          }
        </vt-card>

        <vt-card title="À venir" class="flex-1 gap-4">
          @if (!groups().length) {
            <vt-empty-state
              icon="lucideCalendar"
              title="Aucun rendez-vous à venir"
              [description]="
                settings()?.enabled
                  ? 'Les réservations faites sur votre site apparaîtront ici.'
                  : 'Ouvrez la réservation en ligne pour recevoir vos premiers rendez-vous.'
              "
            />
          }
          @for (group of groups(); track group.key) {
            <section class="flex flex-col gap-2" [attr.aria-label]="group.title">
              <h3 class="text-sm font-semibold capitalize text-ink-2">{{ group.title }}</h3>
              <ul class="flex flex-col gap-2">
                @for (item of group.items; track item.id) {
                  <li
                    class="flex flex-col gap-2 rounded-tile border border-line p-3.5 sm:flex-row sm:items-center"
                    [class.opacity-60]="item.status === 'CANCELLED'"
                  >
                    <span class="w-28 shrink-0 font-display text-lg font-bold">{{
                      range(item)
                    }}</span>
                    <span class="flex min-w-0 flex-1 flex-col">
                      <a
                        [routerLink]="['/prospects', item.leadId]"
                        class="truncate font-semibold text-ink hover:underline"
                        >{{ item.customer.name }}</a
                      >
                      <span class="truncate text-[13px] text-muted">
                        {{ item.service }}
                        @if (item.customer.phone) {
                          ·
                          <a [href]="'tel:' + item.customer.phone" class="hover:underline">{{
                            item.customer.phone
                          }}</a>
                        }
                      </span>
                    </span>
                    @if (item.status === 'CANCELLED') {
                      <vt-badge tone="neutral">{{
                        item.cancelledBy === 'CUSTOMER' ? 'Annulé par le client' : 'Annulé'
                      }}</vt-badge>
                    } @else if (confirming() === item.id) {
                      <span class="flex gap-2">
                        <button vtButton variant="danger" size="sm" (click)="cancel(item)">
                          Confirmer l’annulation
                        </button>
                        <button vtButton variant="ghost" size="sm" (click)="confirming.set(null)">
                          Garder
                        </button>
                      </span>
                    } @else {
                      <button
                        vtButton
                        variant="secondary"
                        size="sm"
                        (click)="confirming.set(item.id)"
                      >
                        Annuler
                      </button>
                    }
                  </li>
                }
              </ul>
            </section>
          }
          <p class="text-xs text-muted">
            Annuler un rendez-vous prévient votre client par e-mail et libère le créneau.
          </p>
        </vt-card>
      </div>
    }
  `,
})
export class AppointmentsPage {
  private readonly http = inject(HttpClient);
  private readonly site = inject(SiteContext);

  protected readonly days = WEEK_DAYS;
  protected readonly selects = [
    {
      key: 'durationMinutes',
      label: 'Durée',
      values: APPOINTMENT_OPTIONS.durationMinutes,
      format: minutesLabel,
    },
    {
      key: 'bufferMinutes',
      label: 'Pause entre deux',
      values: APPOINTMENT_OPTIONS.bufferMinutes,
      format: (v: number) => (v ? `${v} min` : 'Aucune'),
    },
    {
      key: 'noticeHours',
      label: 'Délai de prévenance',
      values: APPOINTMENT_OPTIONS.noticeHours,
      format: (v: number) => (v ? `${v} h` : 'Aucun'),
    },
    {
      key: 'horizonDays',
      label: 'Réservable jusqu’à',
      values: APPOINTMENT_OPTIONS.horizonDays,
      format: (v: number) => `${v} jours`,
    },
  ] as const;

  protected readonly settings = signal<AppointmentSettings | null>(null);
  private readonly upcoming = signal<AppointmentItem[]>([]);
  protected readonly loadError = signal<string | null>(null);
  protected readonly formError = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly saved = signal(false);
  protected readonly confirming = signal<string | null>(null);

  /** Rendez-vous groupés par jour (heure de Paris). */
  protected readonly groups = computed(() => {
    const groups = new Map<string, { key: string; title: string; items: AppointmentItem[] }>();
    for (const item of this.upcoming()) {
      const start = new Date(item.startsAt);
      const key = DAY_KEY.format(start);
      const group = groups.get(key) ?? { key, title: DAY_TITLE.format(start), items: [] };
      group.items.push(item);
      groups.set(key, group);
    }
    return [...groups.values()];
  });

  constructor() {
    effect(() => {
      if (
        this.site.siteId() &&
        hasFeature(this.site.layout.value()?.plan ?? null, 'appointments')
      ) {
        void this.load();
      }
    });
  }

  protected async load(): Promise<void> {
    const siteId = this.site.siteId();
    if (!siteId) return;
    this.loadError.set(null);
    try {
      const response = await firstValueFrom(
        this.http.get<AppointmentsResponse<AppointmentSettings>>(
          `/api/sites/${siteId}/appointments`,
        ),
      );
      this.settings.set(response.settings);
      this.upcoming.set(response.upcoming);
    } catch (error) {
      this.loadError.set(apiErrorMessage(error, 'Vos rendez-vous n’ont pas pu être chargés.'));
    }
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected dayShort(day: WeekDay): string {
    return DAYS[day].short;
  }

  protected dayLabel(day: WeekDay): string {
    return DAYS[day].long;
  }

  protected range(item: AppointmentItem): string {
    return `${TIME.format(new Date(item.startsAt))} - ${TIME.format(new Date(item.endsAt))}`.replace(
      /:/g,
      'h',
    );
  }

  protected patch(change: Partial<AppointmentSettings>): void {
    this.saved.set(false);
    this.settings.update((current) => (current ? { ...current, ...change } : current));
  }

  protected setNumber(key: (typeof this.selects)[number]['key'], event: Event): void {
    this.patch({ [key]: Number((event.target as HTMLSelectElement).value) });
  }

  private setHours(change: (hours: Slot[]) => Slot[]): void {
    const current = this.settings();
    if (current) this.patch({ hours: change([...current.hours]) });
  }

  protected patchSlot(index: number, values: Partial<Slot>): void {
    this.setHours((hours) => hours.map((slot, i) => (i === index ? { ...slot, ...values } : slot)));
  }

  protected toggleDay(index: number, day: WeekDay): void {
    this.setHours((hours) =>
      hours.map((slot, i) => {
        if (i !== index) return slot;
        const days = slot.days.includes(day)
          ? slot.days.filter((value) => value !== day)
          : WEEK_DAYS.filter((value) => value === day || slot.days.includes(value));
        return { ...slot, days };
      }),
    );
  }

  protected addSlot(): void {
    this.setHours((hours) => [...hours, { days: ['SATURDAY'], opens: '09:00', closes: '12:00' }]);
  }

  protected removeSlot(index: number): void {
    this.setHours((hours) => hours.filter((_slot, i) => i !== index));
  }

  protected async save(): Promise<void> {
    const siteId = this.site.siteId();
    const current = this.settings();
    if (!siteId || !current) return;
    const parsed = appointmentSettingsSchema.safeParse(current);
    if (!parsed.success) {
      this.formError.set('Vérifiez les plages : un jour au moins, et un début avant la fin.');
      return;
    }
    this.saving.set(true);
    this.formError.set(null);
    try {
      const saved = await firstValueFrom(
        this.http.put<AppointmentSettings>(
          `/api/sites/${siteId}/appointments/settings`,
          parsed.data,
        ),
      );
      this.settings.set(saved);
      this.saved.set(true);
    } catch (error) {
      this.formError.set(apiErrorMessage(error, 'Enregistrement impossible. Réessayez.'));
    } finally {
      this.saving.set(false);
    }
  }

  protected async cancel(item: AppointmentItem): Promise<void> {
    const siteId = this.site.siteId();
    if (!siteId) return;
    try {
      await firstValueFrom(
        this.http.post(`/api/sites/${siteId}/appointments/${item.id}/cancel`, {}),
      );
      this.upcoming.update((items) =>
        items.map((other) =>
          other.id === item.id ? { ...other, status: 'CANCELLED', cancelledBy: 'OWNER' } : other,
        ),
      );
    } catch (error) {
      this.formError.set(apiErrorMessage(error, 'Annulation impossible. Réessayez.'));
    } finally {
      this.confirming.set(null);
    }
  }
}
