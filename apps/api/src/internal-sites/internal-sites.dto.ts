import {
  ANALYTICS_LIMITS,
  APPOINTMENT_FORM_LIMITS,
  type InternalAppointmentRequest,
  type InternalCollectRequest,
  type InternalLeadRequest,
  LEAD_FORM_LIMITS,
  LEAD_PHONE,
  SITE_EVENT_TYPES,
  SITE_PATH,
  type SiteEventType,
} from '@vitrio/shared-types';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

/** Espaces de bord retirés et caractères de contrôle supprimés (PostgreSQL refuse l'octet nul). */
const trim = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string'
      ? // eslint-disable-next-line no-control-regex
        value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim()
      : value,
  );

const PATH = SITE_PATH;

export class InternalLeadDto implements InternalLeadRequest {
  @IsString()
  @MaxLength(260)
  host!: string;

  @IsString()
  @MaxLength(64)
  clientIp!: string;

  @IsOptional()
  @IsString()
  @MaxLength(LEAD_FORM_LIMITS.turnstileToken)
  turnstileToken?: string;

  @trim()
  @IsString()
  @IsNotEmpty({ message: 'Indiquez votre nom.' })
  @MaxLength(LEAD_FORM_LIMITS.name)
  name!: string;

  @trim()
  @IsString()
  @Matches(LEAD_PHONE, { message: 'Numéro de téléphone invalide.' })
  phone!: string;

  @IsOptional()
  @trim()
  @ValidateIf((_object: object, value: unknown) => value !== '')
  @IsEmail({}, { message: 'Adresse e-mail invalide.' })
  @MaxLength(LEAD_FORM_LIMITS.email)
  email?: string;

  @IsOptional()
  @trim()
  @IsString()
  @MaxLength(LEAD_FORM_LIMITS.city)
  city?: string;

  @trim()
  @IsString()
  @IsNotEmpty({ message: 'Choisissez le type de demande.' })
  @MaxLength(LEAD_FORM_LIMITS.subject)
  subject!: string;

  @trim()
  @IsString()
  @IsNotEmpty({ message: 'Décrivez votre demande.' })
  @MaxLength(LEAD_FORM_LIMITS.message)
  message!: string;

  @IsBoolean()
  isUrgent!: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(LEAD_FORM_LIMITS.path)
  @Matches(PATH)
  landingPath?: string;

  @IsOptional()
  @IsString()
  @MaxLength(LEAD_FORM_LIMITS.referrer)
  referrer?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @MaxLength(LEAD_FORM_LIMITS.path, { each: true })
  @Matches(PATH, { each: true })
  pagesViewed?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(ANALYTICS_LIMITS.userAgent)
  userAgent?: string;
}

/** Statistique relayée par le serveur de rendu (voir SiteAnalyticsService). */
export class InternalCollectDto implements InternalCollectRequest {
  @IsString()
  @MaxLength(260)
  host!: string;

  @IsString()
  @MaxLength(64)
  clientIp!: string;

  @IsIn(SITE_EVENT_TYPES)
  type!: SiteEventType;

  @IsString()
  @MaxLength(ANALYTICS_LIMITS.path)
  @Matches(PATH)
  path!: string;

  @IsOptional()
  @IsString()
  @MaxLength(ANALYTICS_LIMITS.referrer)
  referrer?: string;

  @IsOptional()
  @IsBoolean()
  entry?: boolean;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(ANALYTICS_LIMITS.engagedSecondsMax)
  seconds?: number;

  @IsOptional()
  @IsString()
  @MaxLength(ANALYTICS_LIMITS.userAgent)
  userAgent?: string;

  @IsOptional()
  @trim()
  @IsString()
  @MaxLength(ANALYTICS_LIMITS.city)
  city?: string;
}

/** Réservation envoyée par la page `/rendez-vous` d'un site (relayée par le serveur de rendu). */
export class InternalAppointmentDto implements InternalAppointmentRequest {
  @IsString()
  @MaxLength(260)
  host!: string;

  @IsString()
  @MaxLength(64)
  clientIp!: string;

  @IsOptional()
  @IsString()
  @MaxLength(LEAD_FORM_LIMITS.turnstileToken)
  turnstileToken?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  userAgent?: string;

  @trim()
  @IsString()
  @IsNotEmpty({ message: 'Choisissez une prestation.' })
  @MaxLength(APPOINTMENT_FORM_LIMITS.service)
  service!: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Jour invalide.' })
  day!: string;

  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'Heure invalide.' })
  time!: string;

  @trim()
  @IsString()
  @IsNotEmpty({ message: 'Indiquez votre nom.' })
  @MaxLength(APPOINTMENT_FORM_LIMITS.name)
  name!: string;

  @trim()
  @IsString()
  @Matches(LEAD_PHONE, { message: 'Numéro de téléphone invalide.' })
  phone!: string;

  /** Obligatoire : la confirmation et le lien d'annulation partent par e-mail. */
  @trim()
  @IsEmail({}, { message: 'Adresse e-mail invalide.' })
  @MaxLength(APPOINTMENT_FORM_LIMITS.email)
  email!: string;

  @IsOptional()
  @trim()
  @IsString()
  @MaxLength(APPOINTMENT_FORM_LIMITS.message)
  message?: string;
}

/** Lien d'annulation d'un rendez-vous (jeton de l'e-mail), sur le domaine du site. */
export class InternalAppointmentTokenDto {
  @IsString()
  @MaxLength(260)
  host!: string;

  @IsString()
  @Matches(/^[A-Za-z0-9_-]{20,100}$/)
  token!: string;
}
