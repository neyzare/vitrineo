import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Post,
  type RawBodyRequest,
  Req,
  UseGuards,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { BillingResponse, CheckoutResponse, PortalResponse } from '@weboria/shared-types';
import type { Request } from 'express';
import { CurrentUser, Public } from '../auth/decorators';
import type { RequestSite, RequestUser } from '../common/http/request';
import { CurrentSite, SiteAccessGuard, SiteRoles } from '../sites/site-access.guard';
import { CheckoutDto, PortalDto } from './billing.dto';
import { BillingService } from './billing.service';
import { StripeWebhookService } from './stripe-webhook.service';

/** Abonnement d'un site (écran AppAbonnement). Paiement et portail : propriétaire seulement. */
@Controller('sites/:siteId/billing')
@UseGuards(SiteAccessGuard)
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  @Get()
  get(@CurrentSite() site: RequestSite): Promise<BillingResponse> {
    return this.billing.billing(site.id);
  }

  /** Souscrire depuis l'écran Abonnement (site en ligne sans abonnement, ou résilié). */
  @Post('checkout')
  @SiteRoles('OWNER')
  checkout(
    @CurrentSite() site: RequestSite,
    @CurrentUser() user: RequestUser,
    @Body() body: CheckoutDto,
  ): Promise<CheckoutResponse> {
    return this.billing.checkout(site.id, user.email, body, 'subscribe');
  }

  @Post('portal')
  @SiteRoles('OWNER')
  portal(@CurrentSite() site: RequestSite, @Body() body: PortalDto): Promise<PortalResponse> {
    return this.billing.portal(site.id, body);
  }
}

/** Webhooks Stripe : sans session, authentifiés par leur signature. */
@Public()
@SkipThrottle()
@Controller('webhooks')
export class StripeWebhookController {
  constructor(private readonly webhooks: StripeWebhookService) {}

  @Post('stripe')
  @HttpCode(200)
  async stripe(
    @Req() req: RawBodyRequest<Request>,
    @Headers('stripe-signature') signature: string | undefined,
  ): Promise<{ received: true }> {
    await this.webhooks.receive(req.rawBody, signature);
    return { received: true };
  }
}
