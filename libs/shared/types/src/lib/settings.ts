/**
 * Paramètres du site (étape 14, maquette AppParametres) : notifications, données et RGPD,
 * accès des collaborateurs, profil du compte.
 */
import type { DataExportStatus, SiteMemberRole } from './enums';
import type { IsoDateTime } from './models';

/** Durées de conservation proposées (mois) ; trois ans au plus, recommandation de la CNIL. */
export const LEAD_RETENTION_MONTHS = [6, 12, 24, 36] as const;
export type LeadRetentionMonths = (typeof LEAD_RETENTION_MONTHS)[number];

/** Délais de relance proposés quand une demande reste sans réponse (minutes). */
export const FOLLOW_UP_DELAYS_MINUTES = [30, 60, 120, 240, 1440] as const;
export type FollowUpDelayMinutes = (typeof FOLLOW_UP_DELAYS_MINUTES)[number];

/** Préférences de notification d'un site, appliquées par le worker. */
export interface NotificationPreferences {
  emailOnLead: boolean;
  smsOnUrgentLead: boolean;
  /** Application mobile à venir : la préférence est déjà enregistrée. */
  pushOnLead: boolean;
  followUpReminder: boolean;
  followUpDelayMinutes: number;
  weeklyDigest: boolean;
  monthlyReport: boolean;
  adHocAdvice: boolean;
}

/** Valeurs d'un site qui n'a encore rien choisi (mêmes défauts que le schéma Prisma). */
export const DEFAULT_NOTIFICATION_PREFERENCES: Readonly<NotificationPreferences> = {
  emailOnLead: true,
  smsOnUrgentLead: false,
  pushOnLead: true,
  followUpReminder: true,
  followUpDelayMinutes: 120,
  weeklyDigest: true,
  monthlyReport: true,
  adHocAdvice: true,
};

/** Dernier export des données du site. */
export interface DataExportItem {
  id: string;
  status: DataExportStatus;
  /** Taille de l'archive (octets), une fois prête. */
  size: number | null;
  createdAt: IsoDateTime;
  /** Date d'effacement de l'archive, une fois prête. */
  expiresAt: IsoDateTime | null;
}

export interface SiteSettingsResponse {
  notifications: NotificationPreferences;
  leadRetentionMonths: number;
  /** Nom du site, à recopier pour confirmer la suppression du compte. */
  siteName: string;
  lastExport: DataExportItem | null;
}

/** Enregistrement partiel : seuls les champs envoyés changent. */
export interface UpdateSiteSettingsRequest {
  notifications?: Partial<NotificationPreferences>;
  leadRetentionMonths?: number;
}

/** Profil du compte connecté (onglet Entreprise). */
export interface UpdateProfileRequest {
  firstName: string;
  lastName: string;
  /** Numéro qui reçoit les SMS des demandes urgentes ; `null` pour le retirer. */
  phone: string | null;
}

/** Suppression du compte : le nom du site recopié à l'identique. */
export interface DeleteAccountRequest {
  confirmation: string;
  /** Mot de passe du compte (nouvelle authentification) ; absent pour un compte Google seul. */
  password?: string;
}

// --- Accès --------------------------------------------------------------------

/** Collaborateurs au plus par site (propriétaires compris, invitations en attente comprises). */
export const MAX_SITE_MEMBERS = 10;

/** Durée de validité d'une invitation. */
export const INVITATION_TTL_DAYS = 7;

export interface SiteMemberItem {
  userId: string;
  firstName: string;
  lastName: string;
  email: string;
  role: SiteMemberRole;
  /** L'utilisateur connecté. */
  isMe: boolean;
  createdAt: IsoDateTime;
}

export interface SiteInvitationItem {
  id: string;
  email: string;
  role: SiteMemberRole;
  expiresAt: IsoDateTime;
  createdAt: IsoDateTime;
}

export interface SiteMembersResponse {
  members: SiteMemberItem[];
  invitations: SiteInvitationItem[];
}

/**
 * Rôles qu'une invitation peut donner. Le propriétaire reste celui qui a créé le site (et
 * paie l'abonnement) : un invité ne peut ni le retirer ni supprimer son compte.
 */
export const INVITABLE_ROLES = ['EDITOR'] as const satisfies readonly SiteMemberRole[];
export type InvitableRole = (typeof INVITABLE_ROLES)[number];

export interface InviteMemberRequest {
  email: string;
  role: InvitableRole;
}

/** Ce que montre le lien d'invitation avant de l'accepter. */
export interface InvitationPreviewResponse {
  siteName: string;
  email: string;
  role: SiteMemberRole;
  invitedBy: string | null;
}

export interface AcceptInvitationRequest {
  token: string;
}

export interface AcceptInvitationResponse {
  siteId: string;
}

export const SITE_ROLE_LABELS: Readonly<Record<SiteMemberRole, string>> = {
  OWNER: 'Propriétaire',
  EDITOR: 'Collaborateur',
};

export const SITE_ROLE_DESCRIPTIONS: Readonly<Record<SiteMemberRole, string>> = {
  OWNER: 'Tous les droits : abonnement, paramètres, données et accès.',
  EDITOR: 'Modifie le site et suit les prospects. Pas d’accès à l’abonnement ni aux données.',
};

/** Codes d'erreur des paramètres (champ `code` des réponses 4xx). */
export const SETTINGS_ERRORS = {
  /** Le compte connecté n'a pas l'adresse invitée. */
  invitationEmailMismatch: 'INVITATION_EMAIL_MISMATCH',
  /** Lien inconnu, expiré ou déjà utilisé. */
  invitationInvalid: 'INVITATION_INVALID',
  /** Un export est déjà en préparation. */
  exportPending: 'EXPORT_PENDING',
  /** Suppression refusée tant qu'un export est en préparation. */
  deletionExportPending: 'DELETION_EXPORT_PENDING',
  /** Compte Google seul : se reconnecter avec Google (moins de 15 min) avant de supprimer. */
  reauthRequired: 'REAUTH_REQUIRED',
} as const;
