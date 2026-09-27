import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  RendererFactory2,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import { LEAD_FORM_LIMITS } from '@vitrio/shared-types';
import { findSection, type SectionOf } from '@vitrio/site-schema';
import { map } from 'rxjs';
import { formatDays, formatTime, telHref } from '../core/format';
import { FORM_CONFIG, SITE } from '../core/site';

/** Message affiché après un envoi refusé (paramètre `demande` de l'URL). */
const FORM_ERRORS: Readonly<Record<string, string>> = {
  erreur: 'Votre demande n’a pas pu être envoyée. Vérifiez les champs, puis réessayez.',
  trop: 'Trop de demandes envoyées depuis votre connexion. Réessayez dans quelques minutes, ou appelez-nous.',
  indisponible: 'Le service est momentanément indisponible. Réessayez, ou appelez-nous.',
};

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
  host: { class: 'on-dark block bg-(--site-primary)' },
  template: `
    <div class="mx-auto grid max-w-6xl gap-10 px-5 py-14 sm:px-8 md:grid-cols-2 lg:py-20">
      <div class="flex flex-col gap-5">
        <h2
          [id]="section().id + '-titre'"
          class="font-display text-3xl font-bold tracking-[-0.02em] text-white sm:text-4xl"
        >
          {{ section().title }}
        </h2>
        @if (section().text) {
          <p class="text-[17px] leading-relaxed text-white/85">{{ section().text }}</p>
        }
        <a
          [href]="tel"
          class="inline-flex h-[54px] items-center justify-center gap-2 self-start rounded-tile bg-accent px-6 text-base font-semibold text-ink hover:bg-accent-hover"
        >
          <ng-icon name="lucidePhone" size="18" aria-hidden="true" />Appeler le
          {{ business.phone }}
        </a>
        <ul class="flex flex-col gap-4 text-[15px] text-white/85">
          @if (business.email) {
            <li class="flex items-start gap-3">
              <ng-icon name="lucideMail" size="20" class="mt-0.5 shrink-0" aria-hidden="true" />
              <a
                [href]="'mailto:' + business.email"
                class="-my-3 inline-flex min-h-11 items-center break-all text-white hover:underline"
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
                  <span class="font-semibold text-white">{{ business.hoursNote }}</span>
                }
              </span>
            </li>
          }
        </ul>
      </div>

      <form
        method="post"
        action="/demande"
        data-lead-form
        class="flex flex-col gap-4 rounded-block bg-surface p-6 text-ink sm:p-7"
        [attr.aria-labelledby]="section().id + '-formulaire'"
      >
        <h3 [id]="section().id + '-formulaire'" class="font-display text-xl font-bold">
          Demander un devis
        </h3>
        @if (error(); as message) {
          <p
            class="rounded-field bg-danger-soft px-3.5 py-2.5 text-sm font-medium text-danger-ink"
            role="alert"
          >
            {{ message }}
          </p>
        }
        <div class="grid gap-4 sm:grid-cols-2">
          <p class="flex flex-col gap-1.5">
            <label for="demande-nom" class="text-sm font-semibold text-ink-2">Nom et prénom</label>
            <input
              id="demande-nom"
              name="name"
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
              autocomplete="address-level2"
              [attr.maxlength]="limits.city"
              [class]="field + ' h-12'"
            />
          </p>
        </div>
        <p class="flex flex-col gap-1.5">
          <label for="demande-besoin" class="text-sm font-semibold text-ink-2">Votre besoin</label>
          <select id="demande-besoin" name="subject" required [class]="field + ' h-12'">
            @for (subject of subjects; track subject) {
              <option [value]="subject">{{ subject }}</option>
            }
          </select>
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
          ></textarea>
        </p>
        <label class="flex min-h-11 cursor-pointer items-center gap-3 text-[15px] font-medium">
          <input type="checkbox" name="isUrgent" value="oui" class="size-5 accent-primary" />
          C’est urgent
        </label>

        <!-- Champ piège : invisible pour les visiteurs, rempli par les robots. -->
        <p class="absolute -left-[9999px]" aria-hidden="true">
          <label for="demande-site">Ne pas remplir</label>
          <input id="demande-site" name="website" tabindex="-1" autocomplete="off" />
        </p>
        <!-- Visite (page d'arrivée, source), complétée par le script du site s'il s'exécute. -->
        <input type="hidden" name="landingPath" />
        <input type="hidden" name="referrer" />
        <input type="hidden" name="pagesViewed" />

        @if (turnstileSiteKey) {
          <div class="cf-turnstile" [attr.data-sitekey]="turnstileSiteKey" data-language="fr"></div>
        }

        <button
          type="submit"
          class="inline-flex h-[54px] cursor-pointer items-center justify-center rounded-tile bg-accent px-6 text-base font-semibold text-ink hover:bg-accent-hover"
        >
          Envoyer ma demande
        </button>
        <p class="text-xs leading-relaxed text-muted">
          Vos informations servent uniquement à vous recontacter.
          <a routerLink="/confidentialite" class="underline hover:text-ink"
            >Politique de confidentialité</a
          >
        </p>
      </form>
    </div>
  `,
})
export class ContactSection {
  readonly section = input.required<SectionOf<'contact'>>();

  private readonly site = inject(SITE);
  protected readonly business = this.site.content.business;
  protected readonly tel = telHref(this.business.phone);
  protected readonly limits = LEAD_FORM_LIMITS;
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

  private readonly query = toSignal(
    inject(ActivatedRoute).queryParamMap.pipe(map((params) => params.get('demande'))),
  );
  protected readonly error = computed(() => FORM_ERRORS[this.query() ?? ''] ?? null);

  constructor() {
    if (this.turnstileSiteKey) this.addTurnstileScript();
  }

  /** Script Turnstile (Cloudflare), ajouté une fois dans le <head> quand il est configuré. */
  private addTurnstileScript(): void {
    const document = inject(DOCUMENT);
    if (document.head.querySelector('script[data-turnstile]')) return;
    const renderer = inject(RendererFactory2).createRenderer(null, null);
    const script = renderer.createElement('script') as HTMLScriptElement;
    renderer.setAttribute(script, 'src', 'https://challenges.cloudflare.com/turnstile/v0/api.js');
    renderer.setAttribute(script, 'async', '');
    renderer.setAttribute(script, 'defer', '');
    renderer.setAttribute(script, 'data-turnstile', '');
    renderer.appendChild(document.head, script);
  }
}
