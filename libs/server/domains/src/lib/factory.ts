import { type DnsChecker, PublicDnsChecker, SandboxDnsChecker } from './dns';
import { type DomainsEnv, ingressFrom } from './env';
import { OvhClient } from './ovh-client';
import { OvhRegistrar } from './ovh-registrar';
import { type DomainRegistrar, SandboxRegistrar } from './registrar';

/** Registrar et vérification DNS selon `DOMAINS_REGISTRAR` (bac à sable ou OVHcloud). */
export function createDomainServices(env: DomainsEnv): {
  registrar: DomainRegistrar;
  dns: DnsChecker;
} {
  if (env.DOMAINS_REGISTRAR === 'sandbox') {
    return { registrar: new SandboxRegistrar(), dns: new SandboxDnsChecker() };
  }
  const client = new OvhClient({
    endpoint: env.OVH_ENDPOINT,
    appKey: env.OVH_APP_KEY ?? '',
    appSecret: env.OVH_APP_SECRET ?? '',
    consumerKey: env.OVH_CONSUMER_KEY ?? '',
  });
  return { registrar: new OvhRegistrar(client), dns: new PublicDnsChecker(ingressFrom(env)) };
}
