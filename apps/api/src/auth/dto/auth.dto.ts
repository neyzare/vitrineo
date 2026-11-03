import {
  type ForgotPasswordRequest,
  type LoginRequest,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  type ResetPasswordRequest,
  type SignupRequest,
  type VerifyEmailRequest,
} from '@weboria/shared-types';
import { normalizeEmail } from '@weboria/server-queues';
import { Transform } from 'class-transformer';
import { IsEmail, IsString, Length, MaxLength, MinLength } from 'class-validator';

/** E-mail normalisé (trim + minuscules) avant validation : forme stockée partout. */
const NormalizedEmail = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? normalizeEmail(value) : value,
  );

const trim = () =>
  Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value));

export class SignupDto implements SignupRequest {
  @NormalizedEmail()
  @IsEmail({}, { message: 'Adresse e-mail invalide.' })
  @MaxLength(254)
  email!: string;

  @IsString()
  @MinLength(PASSWORD_MIN_LENGTH, {
    message: `Le mot de passe doit contenir au moins ${PASSWORD_MIN_LENGTH} caractères.`,
  })
  @MaxLength(PASSWORD_MAX_LENGTH)
  password!: string;

  @trim()
  @IsString()
  @Length(1, 80)
  firstName!: string;

  @trim()
  @IsString()
  @Length(1, 80)
  lastName!: string;
}

export class LoginDto implements LoginRequest {
  @NormalizedEmail()
  @IsEmail({}, { message: 'Adresse e-mail invalide.' })
  @MaxLength(254)
  email!: string;

  @IsString()
  @Length(1, PASSWORD_MAX_LENGTH)
  password!: string;
}

export class ForgotPasswordDto implements ForgotPasswordRequest {
  @NormalizedEmail()
  @IsEmail({}, { message: 'Adresse e-mail invalide.' })
  @MaxLength(254)
  email!: string;
}

export class VerifyEmailDto implements VerifyEmailRequest {
  @IsString()
  @Length(20, 100)
  token!: string;
}

export class ResetPasswordDto implements ResetPasswordRequest {
  @IsString()
  @Length(20, 100)
  token!: string;

  @IsString()
  @MinLength(PASSWORD_MIN_LENGTH, {
    message: `Le mot de passe doit contenir au moins ${PASSWORD_MIN_LENGTH} caractères.`,
  })
  @MaxLength(PASSWORD_MAX_LENGTH)
  password!: string;
}
