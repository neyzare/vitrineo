import type { DomainStatus, PrismaService } from '@weboria/server-prisma';

/** Un domaine inclus dans ces états occupe le droit de la formule (un seul par site). */
export const INCLUDED_DOMAIN_HELD: DomainStatus[] = [
  'REGISTERING',
  'PENDING_VERIFICATION',
  'VERIFIED',
  'ACTIVE',
];

type BillingReader = Pick<PrismaService, 'subscription' | 'invoice'>;

/** Un domaine inclus par site et par période de 12 mois (transféré ou non). */
export const INCLUDED_DOMAIN_PERIOD_MS = 365 * 24 * 60 * 60 * 1000;

/** Code de transfert remis 60 jours après l'achat (ou dès la fin de l'abonnement). */
export const TRANSFER_CODE_DELAY_MS = 60 * 24 * 60 * 60 * 1000;

type DomainReader = Pick<PrismaService, 'domain' | 'site'>;

/**
 * Le droit au domaine inclus est-il déjà utilisé ? Un domaine inclus détenu, ou un domaine
 * inclus commandé depuis moins de 12 mois, même transféré ailleurs puis retiré du site :
 * sinon un abonné pourrait se faire offrir un domaine à chaque transfert.
 */
export async function includedDomainUsed(
  db: DomainReader,
  siteId: string,
  now = new Date(),
): Promise<boolean> {
  const [held, site] = await Promise.all([
    db.domain.count({
      where: { siteId, managedByWeboria: true, status: { in: INCLUDED_DOMAIN_HELD } },
    }),
    db.site.findUnique({ where: { id: siteId }, select: { includedDomainRegisteredAt: true } }),
  ]);
  const last = site?.includedDomainRegisteredAt;
  return held > 0 || (!!last && now.getTime() - last.getTime() < INCLUDED_DOMAIN_PERIOD_MS);
}

/**
 * Le domaine inclus peut être commandé : abonnement actif (ni en relance, ni résilié) dont une
 * facture a été payée. Un artisan ne peut donc pas obtenir un domaine payé par Weboria sans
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
