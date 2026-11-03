import type { Prisma } from '@weboria/server-prisma';

/** Une modification de domaine à la fois par site : verrou sur la ligne du site. */
export async function lockSiteDomains(tx: Prisma.TransactionClient, siteId: string): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM "Site" WHERE "id" = ${siteId}::uuid FOR UPDATE`;
}

/**
 * Sans domaine principal actif (domaine retiré, désactivé ou expiré) : le domaine inclus actif
 * redevient principal, sinon le sous-domaine gratuit. Même règle dans l'API et le worker.
 */
export async function restorePrimaryDomain(
  tx: Prisma.TransactionClient,
  siteId: string,
): Promise<void> {
  const primary = await tx.domain.count({ where: { siteId, isPrimary: true, status: 'ACTIVE' } });
  if (primary) return;
  await tx.domain.updateMany({ where: { siteId, isPrimary: true }, data: { isPrimary: false } });
  const fallback =
    (await tx.domain.findFirst({
      where: { siteId, status: 'ACTIVE', managedByWeboria: true },
      select: { id: true },
    })) ??
    (await tx.domain.findFirst({
      where: { siteId, status: 'ACTIVE', type: 'SUBDOMAIN' },
      select: { id: true },
    }));
  if (fallback) {
    await tx.domain.updateMany({ where: { id: fallback.id, siteId }, data: { isPrimary: true } });
  }
}

/**
 * Purge du cache demandée (outbox) : la date la plus ancienne est gardée, pour que le balayage
 * reprenne au plus tôt une purge perdue.
 */
export async function requestCachePurge(
  tx: Prisma.TransactionClient,
  siteId: string,
): Promise<void> {
  await tx.site.updateMany({
    where: { id: siteId, cachePurgePendingSince: null },
    data: { cachePurgePendingSince: new Date() },
  });
}
