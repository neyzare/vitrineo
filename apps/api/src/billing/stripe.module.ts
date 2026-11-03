import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createStripeClient, type Stripe, StripeCatalog } from '@weboria/server-stripe';
import type { ApiEnv } from '../config/env';

export const STRIPE = Symbol('STRIPE');

/** Stripe configuré ; `null` sans STRIPE_SECRET_KEY (paiement désactivé, développement). */
export interface StripeContext {
  client: Stripe;
  catalog: StripeCatalog;
  webhookSecret: string;
}

@Global()
@Module({
  providers: [
    {
      provide: STRIPE,
      inject: [ConfigService],
      useFactory: (config: ConfigService<ApiEnv, true>): StripeContext | null => {
        const secretKey = config.get('STRIPE_SECRET_KEY', { infer: true });
        const webhookSecret = config.get('STRIPE_WEBHOOK_SECRET', { infer: true });
        if (!secretKey || !webhookSecret) return null;
        const client = createStripeClient(secretKey);
        return { client, catalog: new StripeCatalog(client), webhookSecret };
      },
    },
  ],
  exports: [STRIPE],
})
export class StripeModule {}
