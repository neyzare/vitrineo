import {
  type AcceptInvitationRequest,
  FOLLOW_UP_DELAYS_MINUTES,
  INVITABLE_ROLES,
  type InvitableRole,
  type InviteMemberRequest,
  LEAD_PHONE,
  LEAD_RETENTION_MONTHS,
  type NotificationPreferences,
  type UpdateProfileRequest,
  type UpdateSiteSettingsRequest,
} from '@weboria/shared-types';
import { normalizeEmail } from '@weboria/server-queues';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

const trim = () =>
  Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value));

export class NotificationPreferencesDto implements Partial<NotificationPreferences> {
  @IsOptional()
  @IsBoolean()
  emailOnLead?: boolean;

  @IsOptional()
  @IsBoolean()
  smsOnUrgentLead?: boolean;

  @IsOptional()
  @IsBoolean()
  pushOnLead?: boolean;

  @IsOptional()
  @IsBoolean()
  followUpReminder?: boolean;

  @IsOptional()
  @IsIn(FOLLOW_UP_DELAYS_MINUTES)
  followUpDelayMinutes?: number;

  @IsOptional()
  @IsBoolean()
  weeklyDigest?: boolean;

  @IsOptional()
  @IsBoolean()
  monthlyReport?: boolean;

  @IsOptional()
  @IsBoolean()
  adHocAdvice?: boolean;
}

export class UpdateSiteSettingsDto implements UpdateSiteSettingsRequest {
  @IsOptional()
  @ValidateNested()
  @Type(() => NotificationPreferencesDto)
  notifications?: NotificationPreferencesDto;

  @IsOptional()
  @IsIn(LEAD_RETENTION_MONTHS, { message: 'Durée de conservation invalide.' })
  leadRetentionMonths?: number;
}

export class UpdateProfileDto implements UpdateProfileRequest {
  @trim()
  @IsString()
  @Length(1, 80)
  firstName!: string;

  @trim()
  @IsString()
  @Length(1, 80)
  lastName!: string;

  /** Chaîne vide : numéro retiré. */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() || null : value,
  )
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @Matches(LEAD_PHONE, { message: 'Numéro de téléphone invalide.' })
  phone!: string | null;
}

export class InviteMemberDto implements InviteMemberRequest {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? normalizeEmail(value) : value,
  )
  @IsEmail({}, { message: 'Adresse e-mail invalide.' })
  @MaxLength(254)
  email!: string;

  @IsIn(INVITABLE_ROLES, { message: 'Seuls des collaborateurs peuvent être invités.' })
  role!: InvitableRole;
}

export class AcceptInvitationDto implements AcceptInvitationRequest {
  @IsString()
  @Length(20, 100)
  token!: string;
}
