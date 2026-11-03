import {
  APPOINTMENT_FORM_LIMITS,
  type InternalAppointmentByToken,
  type InternalAppointmentRequest,
  type InternalAvailabilityResponse,
  INTERNAL_TOKEN_HEADER,
  LEAD_FORM_LIMITS,
} from '@weboria/shared-types';
import type { BookingValues } from '../app/core/site';
import type { InternalApiEnv } from './env';
import { apiMessage } from './lead-form';

/**
 * Réservation en ligne (Premium) côté serveur des sites : créneaux, réservation et annulation
 * passent par l'API interne. Rien n'est mis en cache : les créneaux changent à chaque
 * réservation.
 */

type FormBody = Record<string, unknown>;

const text = (body: FormBody, key: string, max: number): string =>
  typeof body[key] === 'string' ? (body[key] as string).trim().slice(0, max) : '';

async function call(
  env: InternalApiEnv,
  path: string,
  init: RequestInit = {},
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  return fetcher(`${env.internalApiUrl}/internal/sites/${path}`, {
    ...init,
    headers: {
      [INTERNAL_TOKEN_HEADER]: env.internalApiToken,
      ...(init.body ? { 'content-type': 'application/json' } : {}),
    },
    signal: AbortSignal.timeout(8_000),
  });
}

/** Créneaux libres ; `null` si l'API ne répond pas (la page invite alors à appeler). */
export async function fetchAvailability(
  host: string,
  clientIp: string,
  env: InternalApiEnv,
  fetcher?: typeof fetch,
): Promise<InternalAvailabilityResponse | null> {
  try {
    const query = `host=${encodeURIComponent(host)}&clientIp=${encodeURIComponent(clientIp)}`;
    const response = await call(env, `appointments/availability?${query}`, {}, fetcher);
    return response.ok ? ((await response.json()) as InternalAvailabilityResponse) : null;
  } catch {
    return null;
  }
}

/** Champs du formulaire de réservation → requête interne (le site vient du Host). */
export function toAppointmentRequest(
  body: FormBody,
  host: string,
  clientIp: string,
  userAgent?: string,
): InternalAppointmentRequest {
  const message = text(body, 'message', APPOINTMENT_FORM_LIMITS.message + 1);
  const turnstileToken = text(body, 'cf-turnstile-response', LEAD_FORM_LIMITS.turnstileToken);
  return {
    host,
    clientIp,
    service: text(body, 'service', APPOINTMENT_FORM_LIMITS.service + 1),
    day: text(body, 'day', 10),
    time: text(body, 'time', 5),
    name: text(body, 'name', APPOINTMENT_FORM_LIMITS.name + 1),
    phone: text(body, 'phone', 40),
    email: text(body, 'email', APPOINTMENT_FORM_LIMITS.email + 1),
    ...(message ? { message } : {}),
    ...(turnstileToken ? { turnstileToken } : {}),
    ...(userAgent ? { userAgent: userAgent.slice(0, 500) } : {}),
  };
}

export type BookingOutcome =
  | { kind: 'booked' }
  | { kind: 'rejected'; status: 409 | 422 | 429 | 503; message: string }
  | { kind: 'unknown-site' };

export async function submitAppointment(
  request: InternalAppointmentRequest,
  env: InternalApiEnv,
  fetcher?: typeof fetch,
): Promise<BookingOutcome> {
  const unavailable = 'La réservation est momentanément indisponible. Réessayez, ou appelez-nous.';
  try {
    const response = await call(
      env,
      'appointments',
      { method: 'POST', body: JSON.stringify(request) },
      fetcher,
    );
    if (response.ok) return { kind: 'booked' };
    if (response.status === 404) return { kind: 'unknown-site' };
    if (response.status === 409 || response.status === 429) {
      return {
        kind: 'rejected',
        status: response.status,
        message: await apiMessage(response, unavailable),
      };
    }
    if (response.status === 400 || response.status === 403) {
      return {
        kind: 'rejected',
        status: 422,
        message: await apiMessage(
          response,
          'Votre réservation n’a pas pu être enregistrée. Vérifiez les champs, puis réessayez.',
        ),
      };
    }
    return { kind: 'rejected', status: 503, message: unavailable };
  } catch {
    return { kind: 'rejected', status: 503, message: unavailable };
  }
}

/** Rendez-vous du lien d'annulation ; `null` : lien inconnu (ou API indisponible). */
export async function appointmentByToken(
  host: string,
  token: string,
  env: InternalApiEnv,
  fetcher?: typeof fetch,
): Promise<InternalAppointmentByToken | null> {
  try {
    const query = `host=${encodeURIComponent(host)}&token=${encodeURIComponent(token)}`;
    const response = await call(env, `appointments/by-token?${query}`, {}, fetcher);
    return response.ok ? ((await response.json()) as InternalAppointmentByToken) : null;
  } catch {
    return null;
  }
}

export async function cancelAppointment(
  host: string,
  token: string,
  env: InternalApiEnv,
  fetcher?: typeof fetch,
): Promise<boolean> {
  try {
    const response = await call(
      env,
      'appointments/cancel',
      { method: 'POST', body: JSON.stringify({ host, token }) },
      fetcher,
    );
    return response.ok;
  } catch {
    return false;
  }
}

/** Saisie renvoyée dans le formulaire après un refus (bornée, jamais journalisée). */
export function bookingValues(body: FormBody): BookingValues {
  const value = (key: string, max: number) => text(body, key, max) || undefined;
  return {
    name: value('name', APPOINTMENT_FORM_LIMITS.name),
    phone: value('phone', 40),
    email: value('email', APPOINTMENT_FORM_LIMITS.email),
    message: value('message', APPOINTMENT_FORM_LIMITS.message),
  };
}
