import type { AppointmentCanceller, AppointmentStatus } from './enums';
import type { IsoDateTime } from './models';

/**
 * Contrats de la prise de rendez-vous en ligne (Premium). `TSettings` : `AppointmentSettings`
 * de `@weboria/site-schema` (validé par l'API avec `appointmentSettingsSchema`).
 */

/** Rendez-vous d'un site dans le dashboard (`GET /sites/:siteId/appointments`). */
export interface AppointmentItem {
  id: string;
  leadId: string;
  service: string;
  startsAt: IsoDateTime;
  endsAt: IsoDateTime;
  status: AppointmentStatus;
  cancelledBy: AppointmentCanceller | null;
  customer: { name: string; phone: string | null; email: string | null };
}

export interface AppointmentsResponse<TSettings = unknown> {
  settings: TSettings;
  /** Rendez-vous à venir (et ceux du jour), annulés compris, dans l'ordre. */
  upcoming: AppointmentItem[];
}

/** Prestations et créneaux libres, pour la page de réservation d'un site (API interne). */
export interface InternalAvailabilityResponse {
  services: string[];
  durationMinutes: number;
  days: { day: string; times: string[] }[];
}

/** Réservation envoyée par le formulaire d'un site (relayée par le serveur de rendu). */
export interface InternalAppointmentRequest {
  host: string;
  clientIp: string;
  service: string;
  /** Jour et heure de Paris choisis (`2026-10-14`, `09:30`). */
  day: string;
  time: string;
  name: string;
  phone: string;
  email: string;
  message?: string;
  turnstileToken?: string;
  userAgent?: string;
}

/** Rendez-vous retrouvé par le jeton du lien d'annulation (page d'annulation du site). */
export interface InternalAppointmentByToken {
  service: string;
  day: string;
  time: string;
  status: AppointmentStatus;
}

/** Limites du formulaire de réservation (sites, API). */
export const APPOINTMENT_FORM_LIMITS = {
  name: 80,
  email: 254,
  message: 1000,
  service: 60,
} as const;
