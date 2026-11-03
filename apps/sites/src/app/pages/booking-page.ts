import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute, type CanMatchFn, RouterLink } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import { APPOINTMENT_FORM_LIMITS } from '@weboria/shared-types';
import { telHref } from '../core/format';
import { Seo } from '../core/seo';
import { BOOKING, FORM_CONFIG, SITE } from '../core/site';
import { addTurnstileScript } from '../core/turnstile';

/** Pages de réservation servies seulement quand la réservation est ouverte (Premium). */
export const isBookingOpen: CanMatchFn = () => inject(SITE).appointments === true;

const FIELD =
  'w-full rounded-field border border-field-border bg-surface px-3.5 text-base text-ink placeholder:text-faint focus-visible:border-primary';

const dayFormat = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', ...options });
const WEEKDAY = dayFormat({ weekday: 'short' });
const DAY_NUMBER = dayFormat({ day: 'numeric' });
const MONTH = dayFormat({ month: 'short' });
const LONG = dayFormat({ weekday: 'long', day: 'numeric', month: 'long' });

/** « mardi 14 octobre » pour un jour `2026-10-14`. */
export function longDay(day: string): string {
  return LONG.format(new Date(`${day}T12:00:00Z`));
}

/** « 9h30 » pour `09:30`. */
export function shortTime(time: string): string {
  const [hours, minutes] = time.split(':');
  return `${Number(hours)}h${minutes === '00' ? '' : minutes}`;
}

/**
 * Réservation en ligne (Premium), sans JavaScript : prestation, jour et heure se choisissent
 * par des liens (paramètres de l'adresse), puis le formulaire est envoyé au serveur du site
 * (`POST /rendez-vous`). Créneaux lus par server.ts à chaque visite (jamais en cache).
 */
@Component({
  selector: 'vs-booking-page',
  imports: [NgIcon, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="on-dark band bg-(--band-bg)">
      <div class="mx-auto flex max-w-4xl flex-col gap-3 px-5 py-12 sm:px-8 lg:py-16">
        <h1
          class="font-display text-[34px] leading-[1.08] font-bold tracking-[-0.02em] text-(--band-ink) sm:text-5xl"
        >
          Prendre rendez-vous
        </h1>
        <p class="text-[17px] leading-relaxed text-(--band-muted)">
          {{ businessName }} : choisissez votre créneau, la confirmation vous est envoyée par
          e-mail.
        </p>
      </div>
    </div>

    <div class="bg-background">
      <div class="mx-auto flex max-w-4xl flex-col gap-10 px-5 py-12 sm:px-8 lg:py-16">
        @if (!availability) {
          <p class="style-card rounded-block bg-surface p-6 text-[17px] text-ink-2">
            La réservation en ligne est momentanément indisponible.
            <a [href]="tel" class="font-semibold text-ink underline">Appelez-nous au {{ phone }}</a
            >, nous fixons le rendez-vous ensemble.
          </p>
        } @else {
          @if (submission; as failed) {
            <p
              id="reservation-erreur"
              class="rounded-field bg-danger-soft px-4 py-3 font-medium text-danger-ink"
              role="alert"
            >
              {{ failed.error }}
            </p>
          }

          @if (services.length > 1) {
            <section class="flex flex-col gap-4" aria-labelledby="etape-prestation">
              <h2 id="etape-prestation" class="font-display text-2xl font-bold text-ink">
                1. Votre prestation
              </h2>
              <ul class="flex flex-wrap gap-2">
                @for (item of services; track item) {
                  <li>
                    <a
                      routerLink="/rendez-vous"
                      [queryParams]="{ prestation: item }"
                      [class]="choice(item === service)"
                      [attr.aria-current]="item === service ? 'true' : null"
                      >{{ item }}</a
                    >
                  </li>
                }
              </ul>
            </section>
          }

          <section class="flex flex-col gap-4" aria-labelledby="etape-jour">
            <h2 id="etape-jour" class="font-display text-2xl font-bold text-ink">
              {{ step(2) }}. Le jour
            </h2>
            @if (days.length) {
              <ul class="flex [scrollbar-width:thin] gap-2 overflow-x-auto pb-2">
                @for (slots of days; track slots.day) {
                  <li class="shrink-0">
                    <a
                      routerLink="/rendez-vous"
                      [queryParams]="{ prestation: service, jour: slots.day }"
                      [class]="dayClass(slots.day === day)"
                      [attr.aria-current]="slots.day === day ? 'date' : null"
                      [attr.aria-label]="long(slots.day)"
                    >
                      <span class="text-xs font-semibold uppercase">{{ weekday(slots.day) }}</span>
                      <span class="font-display text-2xl font-bold">{{
                        dayNumber(slots.day)
                      }}</span>
                      <span class="text-xs">{{ month(slots.day) }}</span>
                    </a>
                  </li>
                }
              </ul>
            } @else {
              <p class="text-[17px] text-ink-2">
                Aucun créneau disponible pour le moment.
                <a [href]="tel" class="font-semibold text-ink underline">Appelez-nous</a> pour
                trouver une date.
              </p>
            }
          </section>

          @if (day; as selectedDay) {
            <section class="flex flex-col gap-4" aria-labelledby="etape-heure">
              <h2 id="etape-heure" class="font-display text-2xl font-bold text-ink">
                {{ step(3) }}. L’heure, {{ long(selectedDay) }}
              </h2>
              <ul class="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-6">
                @for (slot of times; track slot) {
                  <li>
                    <a
                      routerLink="/rendez-vous"
                      [queryParams]="{ prestation: service, jour: selectedDay, heure: slot }"
                      fragment="vos-coordonnees"
                      [class]="choice(slot === time) + ' w-full justify-center'"
                      [attr.aria-current]="slot === time ? 'true' : null"
                      >{{ short(slot) }}</a
                    >
                  </li>
                }
              </ul>
            </section>
          }

          @if (time && day) {
            <form
              method="post"
              action="/rendez-vous"
              id="vos-coordonnees"
              class="on-light style-card flex scroll-mt-24 flex-col gap-4 rounded-block bg-surface p-6 text-ink sm:p-7"
              aria-labelledby="etape-coordonnees"
            >
              <h2 id="etape-coordonnees" class="font-display text-2xl font-bold">
                {{ step(4) }}. Vos coordonnées
              </h2>
              <p class="rounded-tile bg-background px-4 py-3 text-[15px] text-ink-2">
                <strong class="font-semibold text-ink">{{ service || 'Rendez-vous' }}</strong
                >, {{ long(day) }} à {{ short(time) }} ({{ duration }} min).
                <a
                  routerLink="/rendez-vous"
                  [queryParams]="{ prestation: service, jour: day }"
                  class="font-semibold text-ink underline"
                  >Changer</a
                >
              </p>
              <input type="hidden" name="service" [value]="service || 'Rendez-vous'" />
              <input type="hidden" name="day" [value]="day" />
              <input type="hidden" name="time" [value]="time" />
              <div class="grid gap-4 sm:grid-cols-2">
                <p class="flex flex-col gap-1.5">
                  <label for="rdv-nom" class="text-sm font-semibold text-ink-2"
                    >Nom et prénom</label
                  >
                  <input
                    id="rdv-nom"
                    name="name"
                    autocomplete="name"
                    required
                    [attr.maxlength]="limits.name"
                    [value]="values.name ?? ''"
                    [class]="field + ' h-12'"
                  />
                </p>
                <p class="flex flex-col gap-1.5">
                  <label for="rdv-telephone" class="text-sm font-semibold text-ink-2"
                    >Téléphone</label
                  >
                  <input
                    id="rdv-telephone"
                    name="phone"
                    type="tel"
                    autocomplete="tel"
                    required
                    [value]="values.phone ?? ''"
                    [class]="field + ' h-12'"
                  />
                </p>
              </div>
              <p class="flex flex-col gap-1.5">
                <label for="rdv-email" class="text-sm font-semibold text-ink-2"
                  >E-mail <span class="font-normal text-muted">(pour la confirmation)</span></label
                >
                <input
                  id="rdv-email"
                  name="email"
                  type="email"
                  autocomplete="email"
                  required
                  [attr.maxlength]="limits.email"
                  [value]="values.email ?? ''"
                  [class]="field + ' h-12'"
                />
              </p>
              <p class="flex flex-col gap-1.5">
                <label for="rdv-message" class="text-sm font-semibold text-ink-2"
                  >Un mot pour nous <span class="font-normal text-muted">(facultatif)</span></label
                >
                <textarea
                  id="rdv-message"
                  name="message"
                  rows="3"
                  [attr.maxlength]="limits.message"
                  [value]="values.message ?? ''"
                  [class]="field + ' py-3 leading-normal'"
                ></textarea>
              </p>
              <!-- Champ piège : invisible pour les visiteurs, rempli par les robots. -->
              <p class="absolute -left-[9999px]" aria-hidden="true">
                <label for="rdv-piege">Ne pas remplir</label>
                <input id="rdv-piege" name="hp_ref" tabindex="-1" autocomplete="off" />
              </p>
              @if (turnstileSiteKey) {
                <div
                  class="cf-turnstile"
                  [attr.data-sitekey]="turnstileSiteKey"
                  data-language="fr"
                ></div>
              }
              <button
                type="submit"
                class="style-button inline-flex h-[54px] items-center justify-center gap-2 rounded-tile bg-accent px-6 text-base font-semibold text-ink hover:bg-accent-hover"
              >
                <ng-icon name="lucideCheck" size="18" aria-hidden="true" />Confirmer le rendez-vous
              </button>
              <p class="text-xs leading-relaxed text-muted">
                Vos coordonnées servent uniquement à gérer ce rendez-vous.
                <a routerLink="/confidentialite" class="underline">Politique de confidentialité</a>
              </p>
            </form>
          }
        }
      </div>
    </div>
  `,
})
export class BookingPage {
  private readonly site = inject(SITE);
  private readonly booking = inject(BOOKING);
  protected readonly turnstileSiteKey = inject(FORM_CONFIG).turnstileSiteKey;
  protected readonly field = FIELD;
  protected readonly limits = APPOINTMENT_FORM_LIMITS;
  protected readonly businessName = this.site.content.business.name;
  protected readonly phone = this.site.content.business.phone;
  protected readonly tel = telHref(this.phone);
  protected readonly availability = this.booking.availability ?? null;
  protected readonly submission = this.booking.submission;
  protected readonly values = this.submission?.values ?? {};
  protected readonly services = this.availability?.services ?? [];
  protected readonly duration = this.availability?.durationMinutes ?? 0;
  protected readonly days = this.availability?.days ?? [];

  private readonly query = inject(ActivatedRoute).snapshot.queryParamMap;
  /** Prestation choisie ; la première par défaut (le visiteur peut en changer). */
  protected readonly service =
    this.services.find((item) => item === this.query.get('prestation')) ?? this.services[0] ?? '';
  /** Jour choisi parmi ceux qui ont des créneaux ; sinon le premier libre. */
  protected readonly day: string | null =
    this.days.find((slots) => slots.day === this.query.get('jour'))?.day ??
    this.days[0]?.day ??
    null;
  protected readonly times = this.days.find((slots) => slots.day === this.day)?.times ?? [];
  protected readonly time = this.times.find((slot) => slot === this.query.get('heure')) ?? null;

  constructor() {
    inject(Seo).apply({
      title: `Prendre rendez-vous - ${this.businessName}`,
      description: `Réservez votre rendez-vous en ligne chez ${this.businessName} : choisissez votre créneau, confirmation immédiate.`,
      path: '/rendez-vous',
    });
    if (this.turnstileSiteKey && this.time) addTurnstileScript();
  }

  /** Numéro de l'étape (sans choix de prestation, la numérotation commence au jour). */
  protected step(index: number): number {
    return this.services.length > 1 ? index : index - 1;
  }

  protected choice(selected: boolean): string {
    return `style-button inline-flex min-h-11 items-center rounded-tile border px-4 text-[15px] font-semibold ${
      selected
        ? 'border-ink bg-ink text-surface'
        : 'border-line bg-surface text-ink-2 hover:text-ink'
    }`;
  }

  protected dayClass(selected: boolean): string {
    return `flex w-[76px] flex-col items-center gap-0.5 rounded-tile border px-2 py-3 ${
      selected
        ? 'border-ink bg-ink text-surface'
        : 'border-line bg-surface text-ink-2 hover:text-ink'
    }`;
  }

  protected weekday(day: string): string {
    return WEEKDAY.format(new Date(`${day}T12:00:00Z`)).replace('.', '');
  }

  protected dayNumber(day: string): string {
    return DAY_NUMBER.format(new Date(`${day}T12:00:00Z`));
  }

  protected month(day: string): string {
    return MONTH.format(new Date(`${day}T12:00:00Z`)).replace('.', '');
  }

  protected long(day: string): string {
    return longDay(day);
  }

  protected short(time: string): string {
    return shortTime(time);
  }
}
