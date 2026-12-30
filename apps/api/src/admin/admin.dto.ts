import {
  BILLING_INTERVALS,
  type BillingInterval,
  type CreateInvoiceRequest,
  type CreatePromoCodeRequest,
  INVOICE_DESCRIPTION_MAX,
  PLAN_IDS,
  type PlanId,
  PROMO_CODE_PATTERN,
  PROMO_MAX_MONTHS,
  type UnlockAdminRequest,
  type UpdatePromoCodeRequest,
} from '@vitrio/shared-types';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  Min,
} from 'class-validator';

export class CreatePromoCodeDto implements CreatePromoCodeRequest {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @Matches(PROMO_CODE_PATTERN, {
    message: 'Code : 3 à 30 caractères, lettres, chiffres et tirets seulement.',
  })
  code!: string;

  @IsIn(PLAN_IDS)
  plan!: PlanId;

  @IsIn(BILLING_INTERVALS)
  interval!: BillingInterval;

  @IsInt()
  @Min(0)
  priceCents!: number;

  @IsInt()
  @Min(1)
  @Max(PROMO_MAX_MONTHS)
  months!: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  maxRedemptions?: number;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  expiresOn?: string;

  @IsBoolean()
  newCustomersOnly!: boolean;
}

export class UpdatePromoCodeDto implements UpdatePromoCodeRequest {
  @IsBoolean()
  active!: boolean;
}

export class CreateInvoiceDto implements CreateInvoiceRequest {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, INVOICE_DESCRIPTION_MAX)
  description!: string;

  @IsInt()
  @Min(100)
  @Max(10_000_000)
  amountExclTaxCents!: number;

  @IsBoolean()
  send!: boolean;
}

export class InvoicesQueryDto {
  @IsOptional()
  @IsUUID()
  siteId?: string;
}

export class UnlockAdminDto implements UnlockAdminRequest {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.replace(/\s/g, '') : value,
  )
  @Matches(/^\d{6}$/, { message: 'Le code comporte 6 chiffres.' })
  code!: string;
}
