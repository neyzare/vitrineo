import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { QUEUES } from '@weboria/server-queues';
import { SitesModule } from '../sites/sites.module';
import { BillingController, StripeWebhookController } from './billing.controller';
import { BillingService } from './billing.service';
import { StripeWebhookService } from './stripe-webhook.service';

@Module({
  imports: [SitesModule, BullModule.registerQueue({ name: QUEUES.billing })],
  controllers: [BillingController, StripeWebhookController],
  providers: [BillingService, StripeWebhookService],
  exports: [BillingService],
})
export class BillingModule {}
