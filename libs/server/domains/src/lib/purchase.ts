import type { DomainStatus, PrismaService } from '@vitrio/server-prisma';

/** Un domaine inclus dans ces états occupe le droit de la formule (un seul par site). */
export const INCLUDED_DOMAIN_HELD: DomainStatus[] = [
  'REGISTERING',
  'PENDING_VERIFICATION',
  'VERIFIED',
  'ACTIVE',
];

type BillingReader = Pick<PrismaService, 'subscription' | 'invoice'>;

/**
 * Le domaine inclus peut être commandé : abonnement actif (ni en relance, ni résilié) dont une
 * facture a été payée. Un artisan ne peut donc pas obtenir un domaine payé par Vitrio sans
 * avoir payé. Sans Stripe (développement), toujours vrai.
 */
export async function includedDomainPaid(
  db: BillingReader,
  siteId: string,
  billingEnabled: boolean,
): Promise<boolean> {
  if (!billingEnabled) return true;
  const [subscription, paid] = await Promise.all([
    db.subscription.findUnique({ where: { siteId }, select: { status: true } }),
    db.invoice.count({ where: { siteId, status: 'PAID', amountInclTaxCents: { gt: 0 } } }),
  ]);
  return subscription?.status === 'ACTIVE' && paid > 0;
}
