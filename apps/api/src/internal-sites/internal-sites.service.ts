import { Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '@vitrio/server-prisma';
import { parseSiteContent } from '@vitrio/site-schema';
import {
  HEX_COLOR,
  isServableDomain,
  normalizeHostname,
  type SiteRenderResponse,
} from '@vitrio/shared-types';
import { SiteCacheService } from '../site-cache/site-cache.service';

/** Couleur de repli si la couleur stockée n'est pas un `#RRGGBB` (jamais injectée telle quelle). */
const FALLBACK_COLOR = '#0e7c66';

/**
 * Résolution Host → site publié pour le SSR, avec cache Redis à deux niveaux (hôte → site,
 * site → contenu). En régime normal, aucune requête en base par page vue.
 *
 * - 404 : hôte réellement inconnu, domaine non actif, site non actif ou jamais publié ;
 * - 503 : contenu publié illisible (le CDN continue de servir la version en cache).
 */
@Injectable()
export class InternalSitesService {
  private readonly logger = new Logger(InternalSitesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: SiteCacheService,
  ) {}

  async byHost(rawHost: string): Promise<SiteRenderResponse> {
    // En local, le sous-domaine du site est `<slug>.localhost` (SITES_BASE_DOMAIN) : il est
    // en base comme n'importe quel domaine, aucune règle propre au développement ici.
    const hostname = normalizeHostname(rawHost);
    if (!hostname) throw new NotFoundException();

    let siteId = await this.cache.getHostSite(hostname);
    if (siteId === undefined) {
      siteId = await this.findSiteId(hostname);
      await this.cache.setHostSite(hostname, siteId);
    }
    if (!siteId) throw new NotFoundException();

    const cached = await this.cache.getContent(siteId);
    if (cached) return cached;

    const site = await this.loadSite(siteId);
    if (!site) throw new NotFoundException();
    await this.cache.setContent(site);
    return site;
  }

  private async findSiteId(hostname: string): Promise<string | null> {
    const domain = await this.prisma.domain.findUnique({
      where: { hostname },
      select: { status: true, site: { select: { id: true, status: true } } },
    });
    return domain && isServableDomain(domain.status) && domain.site.status === 'ACTIVE'
      ? domain.site.id
      : null;
  }

  private async loadSite(siteId: string): Promise<SiteRenderResponse | null> {
    const site = await this.prisma.site.findUnique({
      where: { id: siteId },
      select: {
        id: true,
        name: true,
        trade: true,
        style: true,
        status: true,
        primaryColor: true,
        leadRetentionMonths: true,
        publishedContent: { select: { data: true, schemaVersion: true, publishedAt: true } },
        domains: { select: { hostname: true, type: true, status: true, isPrimary: true } },
      },
    });
    if (!site || site.status !== 'ACTIVE' || !site.publishedContent) return null;

    const content = parseSiteContent(
      site.publishedContent.data,
      site.publishedContent.schemaVersion,
    );
    if (!content.success) {
      this.logger.error(`Contenu publié invalide pour le site ${siteId} : ${content.error}`);
      throw new ServiceUnavailableException();
    }

    const active = site.domains.filter((domain) => isServableDomain(domain.status));
    const canonical =
      active.find((domain) => domain.isPrimary) ??
      active.find((domain) => domain.type === 'SUBDOMAIN') ??
      active[0];
    if (!canonical) return null;

    return {
      siteId: site.id,
      name: site.name,
      trade: site.trade,
      style: site.style,
      primaryColor: HEX_COLOR.test(site.primaryColor) ? site.primaryColor : FALLBACK_COLOR,
      canonicalHost: canonical.hostname,
      publishedAt: site.publishedContent.publishedAt?.toISOString() ?? null,
      retentionMonths: site.leadRetentionMonths,
      content: content.data,
    };
  }
}
