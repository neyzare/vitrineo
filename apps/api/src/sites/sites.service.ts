import { Injectable } from '@nestjs/common';
import { PrismaService } from '@weboria/server-prisma';
import type { SiteMemberRole, SiteSummary } from '@weboria/shared-types';

@Injectable()
export class SitesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Résumé du site ; `siteId` et `role` viennent du SiteAccessGuard. */
  async summary(siteId: string, role: SiteMemberRole): Promise<SiteSummary> {
    const site = await this.prisma.site.findUniqueOrThrow({
      where: { id: siteId },
      select: {
        id: true,
        name: true,
        slug: true,
        status: true,
        domains: {
          where: { isPrimary: true, status: { in: ['ACTIVE', 'VERIFIED'] } },
          select: { hostname: true },
          take: 1,
        },
      },
    });
    return {
      id: site.id,
      name: site.name,
      slug: site.slug,
      status: site.status,
      role,
      primaryDomain: site.domains[0]?.hostname ?? null,
    };
  }
}
