import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import { LEAD_FORM_LIMITS, LEAD_PHONE_HTML_PATTERN } from '@weboria/shared-types';
import { effectiveVariant, findSection, type SectionOf } from '@weboria/site-schema';
import { formatDays, formatTime, telHref } from '../core/format';
import { FORM_CONFIG, SITE } from '../core/site';
import { addTurnstileScript } from '../core/turnstile';

const FIELD =
  'w-full rounded-field border border-field-border bg-surface px-3.5 text-base text-ink placeholder:text-faint focus-visible:border-primary';

/**
 * Contact et devis : appel direct et formulaire de demande. Le formulaire est un vrai
 * formulaire HTML envoyé au domaine du site (`POST /demande`, serveur de rendu) : il
 * fonctionne sans JavaScript. Le petit script du site n'ajoute que la page d'arrivée et la
 * source de la visite ; Cloudflare Turnstile protège l'envoi quand il est configuré.
 */
@Component({
  selector: 'vs-contact-section',
  imports: [NgIcon, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'on-dark band block bg-(--band-bg)',
    '[class.band-light]': 'centered()',
  },
  template: `
    <div
      class="mx-auto gap-10 px-5 py-14 sm:px-8 lg:py-20"
      [class]="
        centered() ? 'flex max-w-2xl flex-col items-stretch' : 'grid max-w-6xl md:grid-cols-2'
      "
    >
      <div
        class="flex flex-col gap-5"
        [class.items-center]="centered()"
        [class.text-center]="centered()"
      >
        <h2
          [id]="section().id + '-titre'"
          class="font-display text-3xl font-bold tracking-[-0.02em] text-(--band-ink) sm:text-4xl"
        >
          {{ section().title }}
        </h2>
        @if (section().text) {
          <p class="text-[17px] leading-relaxed text-(--band-muted)">{{ section().text }}</p>
        }
        <a
          [href]="tel"
          class="style-button inline-flex h-[54px] items-center justify-center gap-2 rounded-tile bg-accent px-6 text-base font-semibold text-ink hover:bg-accent-hover"
          [class.self-start]="!centered()"
        >
          <ng-icon name="lucidePhone" size="18" aria-hidden="true" />Appeler le
          {{ business.phone }}
        </a>
        @if (booking) {
          <a
            routerLink="/rendez-vous"
            class="style-button inline-flex h-[54px] items-center justify-center gap-2 rounded-tile border border-(--band-line) px-6 text-base font-semibold text-(--band-ink) hover:bg-(--band-hover)"
            [class.self-start]="!centered()"
          >
            <ng-icon name="lucideCalendar" size="18" aria-hidden="true" />Réserver en ligne
          </a>
        }
        <ul
          class="flex gap-4 text-[15px] text-(--band-muted)"
          [class]="
            centered()
              ? 'flex-row flex-wrap justify-center gap-x-8 text-left font-semibold text-(--band-ink)'
              : 'flex-col'
          "
        >
          @if (business.email) {
            <li class="flex items-start gap-3">
              <ng-icon name="lucideMail" size="20" class="mt-0.5 shrink-0" aria-hidden="true" />
              <a
                [href]="'mailto:' + business.email"
                class="-my-3 inline-flex min-h-11 items-center break-all text-(--band-ink) hover:underline"
                >{{ business.email }}</a
              >
            </li>
          }
          <li class="flex items-start gap-3">
            <ng-icon name="lucideMapPin" size="20" class="mt-0.5 shrink-0" aria-hidden="true" />
            <address class="not-italic">
              {{ business.address.street }}<br />{{ business.address.postalCode }}
              {{ business.address.city }}
            </address>
          </li>
          @if (hours.length || business.hoursNote) {
            <li class="flex items-start gap-3">
              <ng-icon name="lucideClock" size="20" class="mt-0.5 shrink-0" aria-hidden="true" />
              <span class="flex flex-col gap-0.5">
                @for (slot of hours; track $index) {
                  <span>{{ slot }}</span>
                }
                @if (business.hoursNote) {
                  <span class="font-semibold text-(--band-ink)">{{ business.hoursNote }}</span>
                }
              </span>
            </li>
          }
        </ul>
      </div>

      <form
        method="post"
        [attr.action]="preview ? null : '/demande'"
        data-lead-form
        class="on-light style-card flex flex-col gap-4 rounded-block bg-surface p-6 text-ink sm:p-7"
        [attr.aria-labelledby]="section().id + '-formulaire'"
      >
        <h3 [id]="section().id + '-formulaire'" class="font-display text-xl font-bold">
          Demander un devis
        </h3>
        <p class="-mt-2 text-sm text-muted">
          Tous les champs sont obligatoires, sauf mention contraire.
        </p>
        @if (submission?.error; as message) {
          <!-- Rendu après un envoi refusé : le message reçoit le focus (lu par les lecteurs
               d'écran, page amenée au formulaire), la saisie est conservée. Sans JavaScript,
               autofocus est le seul moyen d'y conduire le visiteur. -->
          <!-- eslint-disable @angular-eslint/template/no-autofocus -->
          <p
            id="demande-erreur"
            tabindex="-1"
            autofocus
            class="rounded-field bg-danger-soft px-3.5 py-2.5 text-sm font-medium text-danger-ink"
            role="alert"
          >
            {{ message }}
          </p>
          <!-- eslint-enable @angular-eslint/template/no-autofocus -->
        }
        <div class="grid gap-4 sm:grid-cols-2">
          <p class="flex flex-col gap-1.5">
            <label for="demande-nom" class="text-sm font-semibold text-ink-2">Nom et prénom</label>
            <input
              id="demande-nom"
              name="name"
              [value]="values.name ?? ''"
              autocomplete="name"
              required
              [attr.maxlength]="limits.name"
              [class]="field + ' h-12'"
            />
          </p>
          <p class="flex flex-col gap-1.5">
            <label for="demande-telephone" class="text-sm font-semibold text-ink-2"
              >Téléphone</label
            >
            <input
              id="demande-telephone"
              name="phone"
              [value]="values.phone ?? ''"
              type="tel"
              autocomplete="tel"
              required
              [class]="field + ' h-12'"
            />
          </p>
          <p class="flex flex-col gap-1.5">
            <label for="demande-email" class="text-sm font-semibold text-ink-2"
              >E-mail <span class="font-normal text-muted">(facultatif)</span></label
            >
            <input
              id="demande-email"
              name="email"
              [value]="values.email ?? ''"
              type="email"
              autocomplete="email"
              [attr.maxlength]="limits.email"
              [class]="field + ' h-12'"
            />
          </p>
          <p class="flex flex-col gap-1.5">
            <label for="demande-commune" class="text-sm font-semibold text-ink-2"
              >Commune <span class="font-normal text-muted">(facultatif)</span></label
            >
            <input
              id="demande-commune"
              name="city"
              [value]="values.city ?? ''"
              autocomplete="address-level2"
              [attr.maxlength]="limits.city"
              [class]="field + ' h-12'"
            />
          </p>
        </div>
        <p class="flex flex-col gap-1.5">
          <label for="demande-besoin" class="text-sm font-semibold text-ink-2">Votre besoin</label>
          <span class="relative">
            <select
              id="demande-besoin"
              name="subject"
              required
              [class]="field + ' h-12 cursor-pointer appearance-none pr-10'"
            >
              <option value="" disabled [selected]="!values.subject">Choisissez…</option>
              @for (subject of subjects; track subject) {
                <option [value]="subject" [selected]="subject === values.subject">
                  {{ subject }}
                </option>
              }
            </select>
            <ng-icon
              name="lucideChevronDown"
              size="18"
              class="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-muted"
              aria-hidden="true"
            />
          </span>
        </p>
        <p class="flex flex-col gap-1.5">
          <label for="demande-message" class="text-sm font-semibold text-ink-2"
            >Votre message</label
          >
          <textarea
            id="demande-message"
            name="message"
            required
            rows="4"
            [attr.maxlength]="limits.message"
            [class]="field + ' py-3 leading-normal'"
            placeholder="Décrivez votre besoin, vos disponibilités…"
            [value]="values.message ?? ''"
          ></textarea>
        </p>
        <p class="flex min-h-11 items-center gap-3">
          <input
            id="demande-urgent"
            type="checkbox"
            name="isUrgent"
            value="oui"
            class="size-5 cursor-pointer accent-primary"
            [checked]="values.isUrgent ?? false"
          />
          <label for="demande-urgent" class="cursor-pointer text-[15px] font-medium"
            >C’est urgent</label
          >
        </p>

        <!-- Champ piège : invisible pour les visiteurs, rempli par les robots. -->
        <p class="absolute -left-[9999px]" aria-hidden="true">
          <label for="demande-piege">Ne pas remplir</label>
          <input id="demande-piege" name="hp_ref" tabindex="-1" autocomplete="off" />
        </p>
        <!-- Page affichée et sa provenance, complétées par le script du site s'il s'exécute
             (jamais si le navigateur refuse le suivi). Parcours, campagne et visites : seulement
             avec le consentement du visiteur (bandeau). -->
        <input type="hidden" name="landingPath" />
        <input type="hidden" name="referrer" />
        <input type="hidden" name="pagesViewed" />
        <input type="hidden" name="campaign" />
        <input type="hidden" name="visitCount" />
        <input type="hidden" name="firstVisitAt" />

        @if (turnstileSiteKey) {
          <noscript>
            <p class="rounded-field bg-accent-soft px-3.5 py-2.5 text-sm text-ink">
              La vérification anti-spam demande JavaScript. Sans lui, appelez-nous directement au
              {{ business.phone }}.
            </p>
          </noscript>
          <div class="cf-turnstile" [attr.data-sitekey]="turnstileSiteKey" data-language="fr"></div>
        }

        @if (preview) {
          <!-- Aperçu de l'éditeur : aucune demande ne doit partir d'un brouillon. -->
          <p class="rounded-field bg-accent-soft px-3.5 py-2.5 text-sm text-ink">
            Aperçu : l’envoi du formulaire est désactivé.
          </p>
        }
        <button
          type="submit"
          class="style-button inline-flex h-[54px] cursor-pointer items-center justify-center rounded-tile bg-accent px-6 text-base font-semibold text-ink hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
          [disabled]="preview"
        >
          Envoyer ma demande
        </button>
        <p class="text-[13px] leading-relaxed text-muted">
          Vos informations servent uniquement à vous recontacter.
          <a routerLink="/confidentialite" class="-my-3 inline-block py-3 underline hover:text-ink"
            >Politique de confidentialité</a
          >
        </p>
      </form>
    </div>
  `,
})
export class ContactSection {
  readonly section = input.required<SectionOf<'contact'>>();
  /** Disposition `centered` : formulaire centré, coordonnées en ligne au-dessus. */
  protected readonly centered = computed(() => effectiveVariant(this.section()) === 'centered');

  private readonly site = inject(SITE);
  /** Aperçu du brouillon (éditeur) : formulaire affiché mais désactivé. */
  protected readonly preview = this.site.preview === true;
  protected readonly business = this.site.content.business;
  protected readonly tel = telHref(this.business.phone);
  protected readonly limits = LEAD_FORM_LIMITS;
  protected readonly phonePattern = LEAD_PHONE_HTML_PATTERN;
  protected readonly field = FIELD;
  protected readonly turnstileSiteKey = inject(FORM_CONFIG).turnstileSiteKey;
  protected readonly hours = this.business.hours.map(
    (slot) => `${formatDays(slot.days)} : ${formatTime(slot.opens)} à ${formatTime(slot.closes)}`,
  );
  /** Types de demande : les services du site, puis « Autre demande ». */
  protected readonly subjects = [
    ...(findSection(this.site.content, 'services')?.items.map((item) => item.title) ?? []),
    'Autre demande',
  ];

  /** Réservation en ligne ouverte (Premium) : lien vers le calendrier. */
  protected readonly booking = this.site.appointments === true;

  /** Envoi refusé rendu à nouveau : message et saisie du visiteur. */
  protected readonly submission = inject(FORM_CONFIG).submission;
  protected readonly values = this.submission?.values ?? {};

  constructor() {
    if (this.turnstileSiteKey) addTurnstileScript();
  }
}
