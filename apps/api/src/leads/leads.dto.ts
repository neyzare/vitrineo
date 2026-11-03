import {
  type CreateLeadRequest,
  CUSTOMER_TYPES,
  type CustomerType,
  LEAD_CONTACT_CHANNELS,
  LEAD_LIMITS,
  LEAD_STATUSES,
  type LeadContactChannel,
  type LeadFilters,
  type LeadStatus,
  LEADS_MAX_PAGE,
  LEADS_MAX_PAGE_SIZE,
  LEADS_PAGE_SIZE,
  type LogLeadContactRequest,
  TRAFFIC_SOURCES,
  type TrafficSource,
  type UpdateLeadRequest,
} from '@weboria/shared-types';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

const trim = () =>
  Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value));

/** Refuse `null` (champ optionnel mais non effaçable) ; `undefined` reste permis. */
const NotNull = () => ValidateIf((_object: object, value: unknown) => value !== undefined);

const STATUS_MESSAGE = `Statut invalide (${LEAD_STATUSES.join(', ')}).`;

export class LeadFiltersDto implements LeadFilters {
  @IsOptional()
  @IsIn(LEAD_STATUSES, { message: STATUS_MESSAGE })
  status?: LeadStatus;

  @IsOptional()
  @IsIn(TRAFFIC_SOURCES, { message: `Source invalide (${TRAFFIC_SOURCES.join(', ')}).` })
  source?: TrafficSource;

  @IsOptional()
  @trim()
  @IsString()
  @MaxLength(LEAD_LIMITS.search)
  q?: string;
}

export class LeadListQueryDto extends LeadFiltersDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(LEADS_MAX_PAGE)
  page = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(LEADS_MAX_PAGE_SIZE)
  pageSize = LEADS_PAGE_SIZE;
}

export class CreateLeadDto implements CreateLeadRequest {
  @trim()
  @IsString()
  @IsNotEmpty({ message: 'Indiquez le nom du prospect.' })
  @MaxLength(LEAD_LIMITS.name)
  name!: string;

  @trim()
  @IsString()
  @IsNotEmpty({ message: 'Résumez la demande en quelques mots.' })
  @MaxLength(LEAD_LIMITS.subject)
  subject!: string;

  @IsOptional()
  @IsIn(CUSTOMER_TYPES)
  customerType?: CustomerType;

  @IsOptional()
  @trim()
  @IsString()
  @MaxLength(LEAD_LIMITS.phone)
  @Matches(/^$|^\+?[0-9 ().-]{6,}$/, { message: 'Numéro de téléphone invalide.' })
  phone?: string;

  @IsOptional()
  @trim()
  @ValidateIf((_object: object, value: unknown) => value !== '')
  @IsEmail({}, { message: 'Adresse e-mail invalide.' })
  @MaxLength(LEAD_LIMITS.email)
  email?: string;

  @IsOptional()
  @trim()
  @IsString()
  @MaxLength(LEAD_LIMITS.city)
  city?: string;

  @IsOptional()
  @trim()
  @IsString()
  @MaxLength(LEAD_LIMITS.postalCode)
  postalCode?: string;

  @IsOptional()
  @trim()
  @IsString()
  @MaxLength(LEAD_LIMITS.message)
  message?: string;

  @IsOptional()
  @IsBoolean()
  isUrgent?: boolean;

  @IsOptional()
  @IsIn(LEAD_STATUSES, { message: STATUS_MESSAGE })
  status?: LeadStatus;
}

export class UpdateLeadDto implements UpdateLeadRequest {
  @NotNull()
  @IsIn(LEAD_STATUSES, { message: STATUS_MESSAGE })
  status?: LeadStatus;

  @IsOptional()
  @IsInt({ message: 'Montant invalide.' })
  @Min(0, { message: 'Le montant ne peut pas être négatif.' })
  @Max(LEAD_LIMITS.amountCents, { message: 'Montant trop élevé.' })
  amountCents?: number | null;

  @IsOptional()
  @IsISO8601({ strict: true }, { message: 'Date de relance invalide.' })
  nextFollowUpAt?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(LEAD_LIMITS.note, { message: `La note est limitée à ${LEAD_LIMITS.note} caractères.` })
  note?: string | null;

  @IsOptional()
  @trim()
  @IsString()
  @MaxLength(LEAD_LIMITS.lostReason)
  lostReason?: string | null;
}

export class LogLeadContactDto implements LogLeadContactRequest {
  @IsIn(LEAD_CONTACT_CHANNELS)
  channel!: LeadContactChannel;
}
