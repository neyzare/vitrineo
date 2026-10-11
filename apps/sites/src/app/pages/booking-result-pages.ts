import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { telHref } from '../core/format';
import { Seo } from '../core/seo';
import { BOOKING, SITE } from '../core/site';
import { longDay, shortTime } from './booking-page';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Rendez-vous confirmé (après `POST /rendez-vous`). Le récapitulatif vient de l'adresse
 * (prestation, jour, heure : aucune donnée personnelle) ; l'e-mail fait foi.
 */
@Component({
  selector: 'vs-booking-confirmed-page',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="bg-background">
      <div class="mx-auto flex max-w-2xl flex-col items-start gap-5 px-5 py-16 sm:px-8 lg:py-24">
        <h1 class="font-display text-[34px] leading-tight font-bold text-ink sm:text-5xl">
          Votre rendez-vous est confirmé
        </h1>
        @if (summary; as text) {
          <p class="style-card rounded-block bg-surface px-5 py-4 text-lg text-ink-2">{{ text }}</p>
        }
        <p class="text-[17px] leading-relaxed text-ink-2">
          Un e-mail de confirmation vient de vous être envoyé, avec un lien pour annuler si besoin.
          Pensez à vérifier vos courriers indésirables.
        </p>
        <a
          routerLink="/"
          class="style-button inline-flex h-[54px] items-center justify-center rounded-tile bg-accent px-6 text-base font-semibold text-ink hover:bg-accent-hover"
          >Retour à l’accueil</a
        >
      </div>
    </div>
  `,
})
export class BookingConfirmedPage {
  private readonly query = inject(ActivatedRoute).snapshot.queryParamMap;
  protected readonly summary = summaryOf(
    this.query.get('prestation'),
    this.query.get('jour'),
    this.query.get('heure'),
  );

  constructor() {
    const name = inject(SITE).content.business.name;
    inject(Seo).apply({
      title: `Rendez-vous confirmé - ${name}`,
      description: `Votre rendez-vous chez ${name} est confirmé.`,
      path: '/rendez-vous/confirme',
      index: false,
    });
  }
}

/** Annulation par le client, depuis le lien de son e-mail. */
@Component({
  selector: 'vs-booking-cancel-page',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="bg-background">
      <div class="mx-auto flex max-w-2xl flex-col items-start gap-5 px-5 py-16 sm:px-8 lg:py-24">
        @if (!appointment) {
          <h1 class="font-display text-4xl font-bold text-ink">Lien d’annulation invalide</h1>
          <p class="text-[17px] text-ink-2">
            Ce lien n’est plus valable : un e-mail plus récent (le rappel) en contient peut-être un
            autre. Vous pouvez aussi nous appeler au
            <a [href]="tel" class="font-semibold text-ink underline">{{ phone }}</a
            >.
          </p>
        } @else if (done || appointment.status === 'CANCELLED') {
          <h1 class="font-display text-4xl font-bold text-ink">Rendez-vous annulé</h1>
          <p class="text-[17px] text-ink-2">
            Votre rendez-vous du {{ summary }} est annulé. Merci de nous avoir prévenus.
          </p>
          @if (bookingOpen) {
            <a
              routerLink="/rendez-vous"
              class="style-button inline-flex h-[54px] items-center justify-center rounded-tile bg-accent px-6 text-base font-semibold text-ink hover:bg-accent-hover"
              >Choisir un autre créneau</a
            >
          }
        } @else {
          <h1 class="font-display text-4xl font-bold text-ink">Annuler votre rendez-vous ?</h1>
          <p class="style-card rounded-block bg-surface px-5 py-4 text-lg text-ink-2">
            {{ summary }}
          </p>
          <form method="post" class="flex flex-col gap-3 sm:flex-row">
            <button
              type="submit"
              class="style-button inline-flex h-[54px] items-center justify-center rounded-tile bg-ink px-6 text-base font-semibold text-surface hover:bg-ink-hover"
            >
              Oui, annuler le rendez-vous
            </button>
            <a
              routerLink="/"
              class="style-button inline-flex h-[54px] items-center justify-center rounded-tile border border-line px-6 text-base font-semibold text-ink"
              >Garder mon rendez-vous</a
            >
          </form>
        }
      </div>
    </div>
  `,
})
export class BookingCancelPage {
  private readonly site = inject(SITE);
  private readonly cancellation = inject(BOOKING).cancellation;
  protected readonly appointment = this.cancellation?.appointment ?? null;
  protected readonly done = this.cancellation?.done ?? false;
  protected readonly bookingOpen = this.site.appointments === true;
  protected readonly phone = this.site.content.business.phone;
  protected readonly tel = telHref(this.phone);
  protected readonly summary = this.appointment
    ? summaryOf(this.appointment.service, this.appointment.day, this.appointment.time)
    : null;

  constructor() {
    inject(Seo).apply({
      title: `Annulation de rendez-vous - ${this.site.content.business.name}`,
      description: 'Annulation d’un rendez-vous réservé en ligne.',
      path: '/rendez-vous',
      index: false,
    });
  }
}

/** « Coupe homme, mardi 14 octobre à 9h30 » ; `null` si l'adresse est incomplète. */
function summaryOf(service: string | null, day: string | null, time: string | null): string | null {
  if (!day || !time || !DAY.test(day) || !TIME.test(time)) return null;
  const when = `${longDay(day)} à ${shortTime(time)}`;
  return service ? `${service.slice(0, 60)}, ${when}` : when;
}
