import {
  BILLING_INTERVALS,
  type BillingInterval,
  type CheckoutRequest,
  PLAN_IDS,
  type PlanId,
  PORTAL_FLOWS,
  type PortalFlow,
  type PortalRequest,
} from '@weboria/shared-types';
import { IsIn, IsOptional } from 'class-validator';

export class CheckoutDto implements CheckoutRequest {
  @IsIn(PLAN_IDS)
  plan!: PlanId;

  @IsIn(BILLING_INTERVALS)
  interval!: BillingInterval;
}

export class PortalDto implements PortalRequest {
  @IsIn(PORTAL_FLOWS)
  flow!: PortalFlow;

  @IsOptional()
  @IsIn(PLAN_IDS)
  plan?: PlanId;

  @IsOptional()
  @IsIn(BILLING_INTERVALS)
  interval?: BillingInterval;
}
