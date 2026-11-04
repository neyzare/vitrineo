import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { NgIcon } from '@ng-icons/core';
import { type Business, WEEK_DAYS, type WeekDay } from '@weboria/site-schema';
import {
  OFFERED_SITE_STYLES,
  PLAN_DETAILS,
  SITE_COLOR_NAMES,
  SITE_COLOR_PALETTE,
  type SiteColor,
  SITE_STYLE_LABELS,
  SITE_STYLES,
  type SiteStyle,
  styleAllowed,
  stylePlan,
} from '@weboria/shared-types';
import { Button, Card, Field, Select, TextInput } from '@weboria/ui';
import { injectFocusLater } from '../core/focus';
import { SiteContext } from '../core/site/site-context';
import { SiteEditorStore } from './site-editor-store';

type Slot = Business['hours'][number];

const DAY_LABELS: Readonly<Record<WeekDay, { short: string; long: string }>> = {
  MONDAY: { short: 'L', long: 'lundi' },
  TUESDAY: { short: 'M', long: 'mardi' },
  WEDNESDAY: { short: 'M', long: 'mercredi' },
  THURSDAY: { short: 'J', long: 'jeudi' },
  FRIDAY: { short: 'V', long: 'vendredi' },
  SATURDAY: { short: 'S', long: 'samedi' },
  SUNDAY: { short: 'D', long: 'dimanche' },
};

/** Identité et coordonnées (maquette AppMonSite) : nom, téléphone, horaires, couleur, style. */
@Component({
  selector: 'vt-identity-card',
  imports: [NgIcon, Button, Card, Field, Select, TextInput],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (store.draft(); as draft) {
      <vt-card title="Identité et coordonnées">
        <vt-field label="Nom affiché" controlId="identity-name" [error]="error('name')" #name>
          <input
            vtInput
            id="identity-name"
            maxlength="80"
            autocomplete="organization"
            [value]="draft.content.business.name"
            [attr.aria-describedby]="name.describedBy()"
            [attr.aria-invalid]="!!error('name')"
            (input)="patchBusiness({ name: value($event) })"
          />
        </vt-field>
        <vt-field label="Téléphone" controlId="identity-phone" [error]="error('phone')" #phone>
          <input
            vtInput
            id="identity-phone"
            type="tel"
            maxlength="20"
            autocomplete="tel"
            [value]="draft.content.business.phone"
            [attr.aria-describedby]="phone.describedBy()"
            [attr.aria-invalid]="!!error('phone')"
            (input)="patchBusiness({ phone: value($event) })"
          />
        </vt-field>

        <fieldset class="flex flex-col gap-2.5">
          <legend class="mb-1.5 text-[13px] font-semibold text-ink-2">Horaires</legend>
          @for (slot of draft.content.business.hours; track $index; let i = $index) {
            <div class="flex flex-col gap-2 rounded-tile border border-line p-3">
              <div
                class="flex flex-wrap gap-1"
                role="group"
                [attr.aria-label]="'Jours du créneau ' + (i + 1)"
              >
                @for (day of days; track day) {
                  <button
                    type="button"
                    class="size-8 cursor-pointer rounded-full border text-xs font-semibold max-lg:size-11 focus-visible:outline-2 focus-visible:outline-primary"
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
              <div class="flex items-center gap-2">
                <input
                  vtInput
                  type="time"
                  class="w-auto flex-1"
                  [value]="slot.opens"
                  [attr.aria-label]="'Ouverture du créneau ' + (i + 1)"
                  (change)="patchSlot(i, { opens: value($event) })"
                />
                <span class="text-sm text-muted">à</span>
                <input
                  vtInput
                  type="time"
                  class="w-auto flex-1"
                  [value]="slot.closes"
                  [attr.aria-label]="'Fermeture du créneau ' + (i + 1)"
                  (change)="patchSlot(i, { closes: value($event) })"
                />
                <button
                  vtButton
                  variant="ghost"
                  size="icon"
                  [attr.aria-label]="'Retirer le créneau ' + (i + 1)"
                  (click)="removeSlot(i)"
                >
                  <ng-icon name="lucideTrash2" size="16" aria-hidden="true" />
                </button>
              </div>
              @if (slotError(i); as message) {
                <p class="text-[13px] text-error">{{ message }}</p>
              }
            </div>
          }
          @if (draft.content.business.hours.length < 7) {
            <button
              vtButton
              variant="ghost"
              size="sm"
              class="self-start"
              data-add-slot
              (click)="addSlot()"
            >
              <ng-icon name="lucidePlus" size="14" aria-hidden="true" />Ajouter un créneau
            </button>
          }
          <vt-field
            label="Précision (facultative)"
            controlId="identity-hours-note"
            [error]="error('hoursNote')"
            #note
          >
            <input
              vtInput
              id="identity-hours-note"
              maxlength="80"
              placeholder="Urgences 7j/7"
              [value]="draft.content.business.hoursNote ?? ''"
              [attr.aria-describedby]="note.describedBy()"
              (input)="patchBusiness({ hoursNote: value($event) })"
            />
          </vt-field>
        </fieldset>

        <fieldset class="flex flex-col gap-2">
          <legend class="mb-2 text-[13px] font-semibold text-ink-2">Couleur principale</legend>
          <div class="flex flex-wrap gap-2">
            @for (color of palette; track color) {
              <button
                type="button"
                class="size-8 cursor-pointer rounded-full max-lg:size-11 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
                [class.border-[3px]]="isColor(color)"
                [class.border-surface]="isColor(color)"
                [class.ring-2]="isColor(color)"
                [class.ring-ink]="isColor(color)"
                [style.background-color]="color"
                [attr.aria-pressed]="isColor(color)"
                [attr.aria-label]="colorName(color)"
                (click)="setColor(color)"
              ></button>
            }
          </div>
        </fieldset>

        <vt-field label="Style" controlId="identity-style">
          <select vtSelect id="identity-style" (change)="setStyle(value($event))">
            @for (style of styles(); track style.value) {
              <option
                [value]="style.value"
                [selected]="style.value === draft.style"
                [disabled]="!style.available"
              >
                {{ style.label }}
              </option>
            }
          </select>
        </vt-field>
      </vt-card>
    }
  `,
})
export class IdentityCard {
  protected readonly store = inject(SiteEditorStore);
  private readonly focusLater = injectFocusLater();
  private readonly siteContext = inject(SiteContext);
  protected readonly days = WEEK_DAYS;
  protected readonly palette = SITE_COLOR_PALETTE;
  private readonly plan = computed(() => this.siteContext.layout.value()?.plan ?? null);
  /**
   * Styles proposés (et l'ancien style du site s'il n'en fait plus partie). Ceux d'une formule
   * supérieure sont grisés, avec la formule qui les débloque.
   */
  protected readonly styles = computed(() => {
    const current = this.store.draft()?.style;
    const ids =
      current && !OFFERED_SITE_STYLES.includes(current)
        ? [current, ...OFFERED_SITE_STYLES]
        : OFFERED_SITE_STYLES;
    return ids.map((style) => {
      const available = style === current || styleAllowed(style, this.plan());
      return {
        value: style,
        available,
        label: available
          ? SITE_STYLE_LABELS[style]
          : `${SITE_STYLE_LABELS[style]} (formule ${PLAN_DETAILS[stylePlan(style)].label})`,
      };
    });
  });

  private readonly color = computed(() => this.store.draft()?.primaryColor.toLowerCase());

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected error(field: string): string | undefined {
    return this.store.issues()[`business.${field}`];
  }

  protected slotError(index: number): string | undefined {
    const prefix = `business.hours.${index}`;
    return Object.entries(this.store.issues()).find(([path]) => path.startsWith(prefix))?.[1];
  }

  protected dayShort(day: WeekDay): string {
    return DAY_LABELS[day].short;
  }

  protected dayLabel(day: WeekDay): string {
    return DAY_LABELS[day].long;
  }

  protected isColor(color: string): boolean {
    return this.color() === color.toLowerCase();
  }

  protected patchBusiness(values: Partial<Business>): void {
    this.store.updateContent((content) => ({
      ...content,
      business: { ...content.business, ...values },
    }));
  }

  private setHours(change: (hours: Slot[]) => Slot[]): void {
    this.store.updateContent((content) => ({
      ...content,
      business: { ...content.business, hours: change([...content.business.hours]) },
    }));
  }

  protected patchSlot(index: number, values: Partial<Slot>): void {
    this.setHours((hours) =>
      hours.map((slot, position) => (position === index ? { ...slot, ...values } : slot)),
    );
  }

  protected toggleDay(index: number, day: WeekDay): void {
    this.setHours((hours) =>
      hours.map((slot, position) => {
        if (position !== index) return slot;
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
    this.setHours((hours) => hours.filter((_slot, position) => position !== index));
    this.focusLater('[data-add-slot]');
  }

  protected colorName(color: string): string {
    return SITE_COLOR_NAMES[color as SiteColor] ?? color;
  }

  protected setColor(color: string): void {
    this.store.update((draft) => ({ ...draft, primaryColor: color }));
  }

  protected setStyle(style: string): void {
    if ((SITE_STYLES as readonly string[]).includes(style)) {
      this.store.update((draft) => ({ ...draft, style: style as SiteStyle }));
    }
  }
}
