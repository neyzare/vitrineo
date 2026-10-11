/**
 * Contrats HTTP de l'authentification et de l'accès aux sites (API ↔ dashboard).
 * Les DTO de l'API (class-validator) implémentent ces interfaces.
 */
import type { SiteMemberRole, SiteStatus } from './enums';

/** Bornes des mots de passe : au moins 10 caractères, au plus 128 (protège Argon2 des entrées énormes). */
export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

export interface SignupRequest {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface ForgotPasswordRequest {
  email: string;
}

/** Confirmation de l'adresse e-mail (lien reçu après l'inscription). */
export interface VerifyEmailRequest {
  token: string;
}

export interface ResetPasswordRequest {
  token: string;
  password: string;
}

/** Utilisateur connecté, tel que le voit le dashboard. */
export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  /** Numéro de téléphone du compte (SMS des demandes urgentes), s'il est renseigné. */
  phone: string | null;
  hasPassword: boolean;
  /**
   * Adresse confirmée (lien reçu à l'inscription). Sans confirmation, aucune notification
   * contenant des données de prospects n'est envoyée.
   */
  emailVerified: boolean;
}

/** Site accessible à l'utilisateur, pour le sélecteur de site. */
export interface SiteSummary {
  id: string;
  name: string;
  slug: string;
  status: SiteStatus;
  role: SiteMemberRole;
  /** Domaine principal actif ou vérifié, sinon null. */
  primaryDomain: string | null;
}

export interface MeResponse {
  user: AuthUser;
  sites: SiteSummary[];
}

/** Configuration publique de l'authentification (options affichées sur l'écran Connexion). */
export interface AuthConfigResponse {
  googleEnabled: boolean;
}
