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
import { PreviewTokenService } from '../content/preview-token.service';
import { SiteCacheService } from '../site-cache/site-cache.service';
import { canonicalHostname, SITE_DOMAIN_SELECT } from '../sites/site-hosts';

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

  /** Images servies : uniquement celles du dossier du site dans le stockage (S3_PUBLIC_URL). */
  private readonly mediaPublicUrl: string | undefined;
  /** Hôte de l'aperçu : domaine des URL absolues d'un site encore sans domaine actif. */
  private readonly previewHost: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: SiteCacheService,
    private readonly previewTokens: PreviewTokenService,
    config: ConfigService<ApiEnv, true>,
  ) {
    this.mediaPublicUrl = config.get('S3_PUBLIC_URL', { infer: true });
    this.previewHost = new URL(config.get('SITES_PREVIEW_URL', { infer: true })).host;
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

  /**
   * Aperçu du brouillon (éditeur) pour un jeton valide : le brouillon, sinon la version en
   * ligne. Jamais mis en cache (chaque enregistrement doit s'y voir), servi quel que soit le
   * statut du site sauf fermé, même sans domaine actif (site en cours de création).
   */
  async preview(token: string): Promise<SiteRenderResponse> {
    const siteId = this.previewTokens.verify(token);
    if (!siteId) throw new NotFoundException();
    const site = await this.prisma.site.findUnique({
      where: { id: siteId },
      select: {
        id: true,
        name: true,
        trade: true,
        status: true,
        leadRetentionMonths: true,
        publishedContent: { select: { publishedAt: true } },
        contents: {
          where: { status: { in: ['DRAFT', 'PUBLISHED'] } },
          select: {
            status: true,
            data: true,
            schemaVersion: true,
            primaryColor: true,
            style: true,
            font: true,
          },
        },
        domains: { select: SITE_DOMAIN_SELECT },
      },
    });
    if (!site || site.status === 'CLOSED') throw new NotFoundException();
    const version =
      site.contents.find((row) => row.status === 'DRAFT') ??
      site.contents.find((row) => row.status === 'PUBLISHED');
    if (!version) throw new NotFoundException();

    const content = parseSiteContent(version.data, version.schemaVersion);
    if (!content.success) {
      this.logger.error(`Brouillon invalide pour le site ${siteId} : ${content.error}`);
      throw new ServiceUnavailableException();
    }
    return {
      siteId: site.id,
      name: site.name,
      trade: site.trade,
      style: version.style,
      font: version.font,
      primaryColor: siteColor(version.primaryColor),
      canonicalHost: canonicalHostname(site.domains) ?? this.previewHost,
      publishedAt: site.publishedContent?.publishedAt?.toISOString() ?? null,
      retentionMonths: site.leadRetentionMonths,
      content: withoutForeignMedia(content.data, mediaHostMatcher(this.mediaPublicUrl, site.id)),
      preview: true,
    };
  }

  private async loadSite(siteId: string): Promise<SiteRenderResponse | null> {
    const site = await this.prisma.site.findUnique({
      where: { id: siteId },
      select: {
        id: true,
        name: true,
        trade: true,
        style: true,
        font: true,
        status: true,
        primaryColor: true,
        leadRetentionMonths: true,
        publishedContent: { select: { data: true, schemaVersion: true, publishedAt: true } },
        domains: { select: SITE_DOMAIN_SELECT },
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

    const canonicalHost = canonicalHostname(site.domains);
    if (!canonicalHost) return null;

    return {
      siteId: site.id,
      name: site.name,
      trade: site.trade,
      style: site.style,
      font: site.font,
      primaryColor: siteColor(site.primaryColor),
      canonicalHost,
      publishedAt: site.publishedContent.publishedAt?.toISOString() ?? null,
      retentionMonths: site.leadRetentionMonths,
      content: withoutForeignMedia(content.data, mediaHostMatcher(this.mediaPublicUrl, site.id)),
    };
  }
}
