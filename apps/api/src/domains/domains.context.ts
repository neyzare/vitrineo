import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createDomainServices,
  type DomainRegistrar,
  type Ingress,
  ingressFrom,
} from '@weboria/server-domains';
import type { ApiEnv } from '../config/env';

export const DOMAINS = Symbol('DOMAINS');

/** Registrar (bac à sable ou OVHcloud) et réglages des domaines, lus une fois. */
export interface DomainsContext {
  registrar: DomainRegistrar;
  ingress: Ingress;
  /** Domaine des sous-domaines gratuits (`weboria.fr`). */
  baseDomain: string;
  /** Prix annuel HT maximal d'un domaine inclus, en centimes. */
  priceCapCents: number;
  /** Extensions proposées à l'achat. */
  tlds: readonly string[];
}

@Global()
@Module({
  providers: [
    {
      provide: DOMAINS,
      inject: [ConfigService],
      useFactory: (config: ConfigService<ApiEnv, true>): DomainsContext => {
        const env = {
          DOMAINS_REGISTRAR: config.get('DOMAINS_REGISTRAR', { infer: true }),
          OVH_ENDPOINT: config.get('OVH_ENDPOINT', { infer: true }),
          OVH_APP_KEY: config.get('OVH_APP_KEY', { infer: true }),
          OVH_APP_SECRET: config.get('OVH_APP_SECRET', { infer: true }),
          OVH_CONSUMER_KEY: config.get('OVH_CONSUMER_KEY', { infer: true }),
          DOMAIN_PRICE_CAP_CENTS: config.get('DOMAIN_PRICE_CAP_CENTS', { infer: true }),
          DOMAIN_TLDS: config.get('DOMAIN_TLDS', { infer: true }),
          SITES_INGRESS_IPV4: config.get('SITES_INGRESS_IPV4', { infer: true }),
          SITES_INGRESS_IPV6: config.get('SITES_INGRESS_IPV6', { infer: true }),
          SITES_CNAME_TARGET: config.get('SITES_CNAME_TARGET', { infer: true }),
        };
        return {
          registrar: createDomainServices(env).registrar,
          ingress: ingressFrom(env),
          baseDomain: config.get('SITES_BASE_DOMAIN', { infer: true }),
          priceCapCents: env.DOMAIN_PRICE_CAP_CENTS,
          tlds: env.DOMAIN_TLDS,
        };
      },
    },
  ],
  exports: [DOMAINS],
})
export class DomainsContextModule {}
