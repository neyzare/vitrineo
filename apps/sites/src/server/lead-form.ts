import {
  type InternalLeadRequest,
  INTERNAL_TOKEN_HEADER,
  LEAD_FORM_LIMITS,
  SITE_PATH,
} from '@weboria/shared-types';
import type { FormSubmission } from '../app/core/site';
import type { InternalApiEnv } from './env';

/** Suite d'un envoi de formulaire : page de remerciement ou retour au formulaire avec un message. */
export type FormOutcome =
  | { kind: 'sent' }
  | { kind: 'rejected'; status: 422 | 429 | 503; message: string }
  | { kind: 'unknown-site' };

const MESSAGES = {
  invalid: 'Votre demande n’a pas pu être envoyée. Vérifiez les champs, puis réessayez.',
  tooMany:
    'Trop de demandes envoyées depuis votre connexion. Réessayez dans quelques minutes, ou appelez-nous.',
  unavailable: 'Le service est momentanément indisponible. Réessayez, ou appelez-nous.',
};

type FormBody = Record<string, unknown>;

const text = (body: FormBody, key: string, max: number): string =>
  typeof body[key] === 'string' ? (body[key] as string).trim().slice(0, max) : '';

/**
 * Champs du formulaire (application/x-www-form-urlencoded) → requête interne. Le site n'est
 * jamais lu dans le formulaire : seul le Host de la requête le désigne.
 */
export function toLeadRequest(
  body: FormBody,
  host: string,
  clientIp: string,
  userAgent?: string,
): InternalLeadRequest {
  const landingPath = text(body, 'landingPath', LEAD_FORM_LIMITS.path);
  const referrer = text(body, 'referrer', LEAD_FORM_LIMITS.referrer);
  const email = text(body, 'email', LEAD_FORM_LIMITS.email);
  const city = text(body, 'city', LEAD_FORM_LIMITS.city);
  const turnstileToken = text(body, 'cf-turnstile-response', LEAD_FORM_LIMITS.turnstileToken);
  // Remplis par le script seulement avec le consentement du visiteur (mesure avancée).
  const pagesViewed = text(body, 'pagesViewed', 2_000)
    .split(',')
    .map((path) => path.trim())
    .filter((path) => SITE_PATH.test(path) && path.length <= LEAD_FORM_LIMITS.path)
    .slice(-LEAD_FORM_LIMITS.pagesViewed);
  const campaign = text(body, 'campaign', LEAD_FORM_LIMITS.campaign);
  const visitCount = Number(text(body, 'visitCount', 6));
  const firstVisitAt = text(body, 'firstVisitAt', 30);
  return {
    host,
    clientIp,
    name: text(body, 'name', LEAD_FORM_LIMITS.name + 1),
    phone: text(body, 'phone', 40),
    ...(email ? { email } : {}),
    ...(city ? { city } : {}),
    subject: text(body, 'subject', LEAD_FORM_LIMITS.subject + 1),
    message: text(body, 'message', LEAD_FORM_LIMITS.message + 1),
    isUrgent: body['isUrgent'] === 'oui',
    ...(SITE_PATH.test(landingPath) ? { landingPath } : {}),
    ...(referrer ? { referrer } : {}),
    ...(pagesViewed.length ? { pagesViewed } : {}),
    ...(campaign ? { campaign } : {}),
    ...(Number.isInteger(visitCount) && visitCount >= 1 && visitCount <= 10_000
      ? { visitCount }
      : {}),
    ...(firstVisitAt && !Number.isNaN(Date.parse(firstVisitAt)) ? { firstVisitAt } : {}),
    ...(turnstileToken ? { turnstileToken } : {}),
    ...(userAgent ? { userAgent: userAgent.slice(0, 500) } : {}),
  };
}

/** Champ piège rempli : envoi d'un robot, ignoré (réponse identique à un envoi réussi). */
export function isSpamTrap(body: FormBody): boolean {
  // Nom sans signification : les navigateurs et gestionnaires de mots de passe ne le
  // remplissent pas (contrairement à « website »), un vrai visiteur n'est donc pas écarté.
  return typeof body['hp_ref'] === 'string' && body['hp_ref'].trim() !== '';
}

/**
 * Requête envoyée depuis une page du site lui-même ? Refuse un envoi posté depuis un autre
 * site (clics gonflés, formulaire soumis ailleurs). Sans en-tête (anciens navigateurs) : accepté.
 */
export function isSameSiteRequest(headers: {
  origin?: string;
  'sec-fetch-site'?: string;
  host?: string;
}): boolean {
  const fetchSite = headers['sec-fetch-site'];
  if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') return false;
  if (!headers.origin || headers.origin === 'null') return true;
  try {
    return new URL(headers.origin).host === headers.host;
  } catch {
    return false;
  }
}

/** Transmet la demande à l'API interne et traduit sa réponse. */
export async function submitLead(
  request: InternalLeadRequest,
  env: InternalApiEnv,
  fetcher: typeof fetch = fetch,
): Promise<FormOutcome> {
  try {
    const response = await fetcher(`${env.internalApiUrl}/internal/sites/leads`, {
      method: 'POST',
      headers: {
        [INTERNAL_TOKEN_HEADER]: env.internalApiToken,
        'content-type': 'application/json',
      },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(8_000),
    });
    if (response.ok) return { kind: 'sent' };
    if (response.status === 404) return { kind: 'unknown-site' };
    if (response.status === 429) {
      // Limite par IP ou par site : l'API dit laquelle.
      return {
        kind: 'rejected',
        status: 429,
        message: await apiMessage(response, MESSAGES.tooMany),
      };
    }
    if (response.status === 400 || response.status === 403) {
      return {
        kind: 'rejected',
        status: 422,
        message: await apiMessage(response, MESSAGES.invalid),
      };
    }
    return { kind: 'rejected', status: 503, message: MESSAGES.unavailable };
  } catch {
    return { kind: 'rejected', status: 503, message: MESSAGES.unavailable };
  }
}

/**
 * Message précis de l'API (« Numéro de téléphone invalide. »), rédigé pour les visiteurs ;
 * sinon le message générique.
 */
export async function apiMessage(response: Response, fallback: string): Promise<string> {
  try {
    const body = (await response.json()) as { message?: unknown };
    const message = Array.isArray(body.message) ? body.message[0] : body.message;
    if (typeof message !== 'string' || !/^[A-ZÀ-Ý]/.test(message) || message.length > 200) {
      return fallback;
    }
    return response.status === 400 ? `${message} Corrigez, puis réessayez.` : message;
  } catch {
    return fallback;
  }
}

/** Valeurs saisies, renvoyées dans le formulaire après un refus (bornées, jamais journalisées). */
export function submittedValues(body: FormBody): FormSubmissionValues {
  const value = (key: string, max: number) => text(body, key, max) || undefined;
  return {
    name: value('name', LEAD_FORM_LIMITS.name),
    phone: value('phone', LEAD_FORM_LIMITS.phone),
    email: value('email', LEAD_FORM_LIMITS.email),
    city: value('city', LEAD_FORM_LIMITS.city),
    subject: value('subject', LEAD_FORM_LIMITS.subject),
    message: value('message', LEAD_FORM_LIMITS.message),
    isUrgent: body['isUrgent'] === 'oui',
  };
}

type FormSubmissionValues = FormSubmission['values'];
