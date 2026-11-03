import type { StartOnboardingRequest } from '@weboria/shared-types';
import { IsOptional, IsString, MaxLength } from 'class-validator';

/** Enveloppe de l'étape Métier ; les valeurs sont validées par `tradeStepSchema`. */
export class StartOnboardingDto implements StartOnboardingRequest {
  @IsString()
  @MaxLength(40)
  trade!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  customTrade?: string;
}
