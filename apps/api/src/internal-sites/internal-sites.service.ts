import { Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '@vitrio/server-prisma';
import { mediaHostMatcher, parseSiteContent, withoutForeignMedia } from '@vitrio/site-schema';
import {
  isServableDomain,
  normalizeHostname,
  siteColor,
  type SiteRenderResponse,
} from '@vitrio/shared-types';
import type { ApiEnv } from '../config/env';
import { SiteCacheService } from '../site-cache/site-cache.service';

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

  /** Images servies : uniquement celles du stockage de médias Vitrio (S3_PUBLIC_URL). */
  private readonly isMediaAllowed: (url: string) => boolean;

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: SiteCacheService,
    config: ConfigService<ApiEnv, true>,
  ) {
    this.isMediaAllowed = mediaHostMatcher(config.get('S3_PUBLIC_URL', { infer: true }));
  }

  async byHost(rawHost: string): Promise<SiteRenderResponse> {
    const siteId = await this.siteIdForHost(rawHost);
    if (!siteId) throw new NotFoundException();

    const cached = await this.cache.getContent(siteId);
    if (cached === 'none') throw new NotFoundException();
    if (cached === 'invalid') throw new ServiceUnavailableException();
    if (cached) return cached;

    let site: SiteRenderResponse | null;
    try {
      site = await this.loadSite(siteId);
    } catch (error) {
      // Contenu illisible : marqué un court instant, pour ne pas relire la base à chaque vue.
      if (error instanceof ServiceUnavailableException)
        await this.cache.markContent(siteId, 'invalid');
      throw error;
    }
    if (!site) {
      await this.cache.markContent(siteId, 'none');
      throw new NotFoundException();
    }
    await this.cache.setContent(site);
    return site;
  }

  /**
   * Site actif servi pour ce Host (domaine actif), sans charger son contenu : un seul accès
   * Redis en régime normal. Sert aussi à la collecte des statistiques, appelée à chaque page vue.
   */
  async siteIdForHost(rawHost: string): Promise<string | null> {
    // En local, le sous-domaine du site est `<slug>.localhost` (SITES_BASE_DOMAIN) : il est
    // en base comme n'importe quel domaine, aucune règle propre au développement ici.
    const hostname = normalizeHostname(rawHost);
    if (!hostname) return null;
    let siteId = await this.cache.getHostSite(hostname);
    if (siteId === undefined) {
      siteId = await this.findSiteId(hostname);
      await this.cache.setHostSite(hostname, siteId);
    }
    return siteId;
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
      primaryColor: siteColor(site.primaryColor),
      canonicalHost: canonical.hostname,
      publishedAt: site.publishedContent.publishedAt?.toISOString() ?? null,
      retentionMonths: site.leadRetentionMonths,
      content: withoutForeignMedia(content.data, this.isMediaAllowed),
    };
  }
}
