import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '@weboria/server-prisma';
import {
  defaultComposition,
  mediaHostMatcher,
  stockMediaMatcher,
  MODEL_HOST_PREFIX,
  modelSampleContent,
  parseSiteContent,
  type SiteContent,
  siteModel,
  sitePlan,
  withoutForeignMedia,
} from '@weboria/site-schema';
import {
  hasFeature,
  isServableDomain,
  normalizeHostname,
  siteColor,
  type SiteHostResponse,
  type SiteRenderResponse,
  type SiteStyle,
  styleAllowed,
} from '@weboria/shared-types';
import { SITE_PLAN_SELECT } from '../billing/site-plan';
import { STRIPE, type StripeContext } from '../billing/stripe.module';
import type { ApiEnv } from '../config/env';
import { PreviewTokenService } from '../content/preview-token.service';
import { type HostSite, SiteCacheService } from '../site-cache/site-cache.service';
import { canonicalHostname, SITE_DOMAIN_SELECT } from '../sites/site-hosts';

/**
 * Résolution Host → site publié pour le SSR, avec cache Redis à deux niveaux (hôte → site,
 * site → contenu). En régime normal, aucune requête en base par page vue.
 *
 * - 404 : hôte réellement inconnu, domaine non actif, site non actif ou jamais publié ;
 * - site en pause (impayé, fin d'abonnement) : état « suspendu » pour une page propre ;
 * - 503 : contenu publié illisible (le CDN continue de servir la version en cache).
 */
@Injectable()
export class InternalSitesService {
  private readonly logger = new Logger(InternalSitesService.name);

  /** Images servies : uniquement celles du dossier du site dans le stockage (S3_PUBLIC_URL). */
  private readonly mediaPublicUrl: string | undefined;
  /** Hôte de l'aperçu : domaine des URL absolues d'un site encore sans domaine actif. */
  private readonly previewHost: string;
  /** Domaine des sous-domaines (`<slug>.weboria.fr`) : sites d'exemple des modèles. */
  private readonly baseDomain: string;
  /** Contenu des sites d'exemple, construit une fois par processus. */
  private readonly modelContents = new Map<string, SiteContent>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: SiteCacheService,
    private readonly previewTokens: PreviewTokenService,
    config: ConfigService<ApiEnv, true>,
    @Optional() @Inject(STRIPE) private readonly stripe: StripeContext | null = null,
  ) {
    this.mediaPublicUrl = config.get('S3_PUBLIC_URL', { infer: true });
    this.previewHost = new URL(config.get('SITES_PREVIEW_URL', { infer: true })).host;
    this.baseDomain = config.get('SITES_BASE_DOMAIN', { infer: true });
  }

  /**
   * Réponse du SSR pour un Host : le site publié, ou l'état « en pause » (le SSR rend alors une
   * page d'indisponibilité, jamais une 404). 404 pour un hôte inconnu.
   */
  async hostResponse(rawHost: string): Promise<SiteHostResponse> {
    // Site d'exemple d'un modèle : rendu seulement. Jamais dans `byHost` (formulaire de
    // demande) : aucun prospect ne peut être créé pour un site qui n'existe pas en base.
    const model = this.modelSite(rawHost);
    if (model) return model;
    const host = await this.hostSite(rawHost);
    if (!host) throw new NotFoundException();
    if (host.suspended) return { suspended: true, siteId: host.siteId, name: host.name };
    return this.renderSite(host.siteId);
  }

  /** Site publié et en ligne pour ce Host (formulaire de demande, vérifications) ; 404 sinon. */
  async byHost(rawHost: string): Promise<SiteRenderResponse> {
    const host = await this.hostSite(rawHost);
    if (!host || host.suspended) throw new NotFoundException();
    return this.renderSite(host.siteId);
  }

  private async renderSite(siteId: string): Promise<SiteRenderResponse> {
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
   * Site en ligne pour ce Host (domaine actif), sans charger son contenu : un seul accès Redis
   * en régime normal. Sert à la collecte des statistiques, appelée à chaque page vue : un site
   * en pause n'en reçoit pas.
   */
  async siteIdForHost(rawHost: string): Promise<string | null> {
    const host = await this.hostSite(rawHost);
    return host && !host.suspended ? host.siteId : null;
  }

  /**
   * Hôte servi par un site en ligne ou en pause (certificat à délivrer). Même cache que les
   * pages vues, cache négatif compris : un flot de noms inconnus ne touche pas la base.
   */
  async isServedHost(rawHost: string): Promise<boolean> {
    return (await this.hostSite(rawHost)) !== null;
  }

  private async hostSite(rawHost: string): Promise<HostSite | null> {
    // En local, le sous-domaine du site est `<slug>.localhost` (SITES_BASE_DOMAIN) : il est
    // en base comme n'importe quel domaine, aucune règle propre au développement ici.
    const hostname = normalizeHostname(rawHost);
    if (!hostname) return null;
    let host = await this.cache.getHostSite(hostname);
    if (host === undefined) {
      host = await this.findHost(hostname);
      await this.cache.setHostSite(hostname, host);
    }
    return host;
  }

  /** Domaine actif d'un site en ligne ou en pause ; `null` sinon (hôte inconnu, 404). */
  private async findHost(hostname: string): Promise<HostSite | null> {
    const domain = await this.prisma.domain.findUnique({
      where: { hostname },
      select: { status: true, site: { select: { id: true, status: true, name: true } } },
    });
    if (!domain || !isServableDomain(domain.status)) return null;
    const site = domain.site;
    if (site.status === 'ACTIVE') return { siteId: site.id, suspended: false };
    if (site.status === 'SUSPENDED') return { siteId: site.id, suspended: true, name: site.name };
    return null;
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
        ...SITE_PLAN_SELECT,
        appointmentSettings: { select: { enabled: true } },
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
      style: this.style(site, version.style),
      font: version.font,
      primaryColor: siteColor(version.primaryColor),
      canonicalHost: canonicalHostname(site.domains) ?? this.previewHost,
      publishedAt: site.publishedContent?.publishedAt?.toISOString() ?? null,
      retentionMonths: site.leadRetentionMonths,
      content: withoutForeignMedia(
        content.data,
        mediaHostMatcher(this.mediaPublicUrl, site.id),
        stockMediaMatcher(this.mediaPublicUrl),
      ),
      multiPage: this.multiPage(site),
      cityPages: this.cityPages(site),
      appointments: this.appointments(site),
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
        ...SITE_PLAN_SELECT,
        appointmentSettings: { select: { enabled: true } },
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
      style: this.style(site, site.style),
      font: site.font,
      primaryColor: siteColor(site.primaryColor),
      canonicalHost,
      publishedAt: site.publishedContent.publishedAt?.toISOString() ?? null,
      retentionMonths: site.leadRetentionMonths,
      content: withoutForeignMedia(
        content.data,
        mediaHostMatcher(this.mediaPublicUrl, site.id),
        stockMediaMatcher(this.mediaPublicUrl),
      ),
      multiPage: this.multiPage(site),
      cityPages: this.cityPages(site),
      appointments: this.appointments(site),
    };
  }

  /**
   * Site d'exemple d'un modèle de la landing (`modele-<id>.<SITES_BASE_DOMAIN>`), construit
   * depuis le catalogue (aucune base, toujours à jour du code). Rendu comme un aperçu : jamais
   * indexé, formulaire désactivé, aucune statistique (aucun site en base pour cet hôte).
   */
  private modelSite(rawHost: string): SiteRenderResponse | null {
    const host = normalizeHostname(rawHost);
    const suffix = `.${this.baseDomain}`;
    if (!host?.startsWith(MODEL_HOST_PREFIX) || !host.endsWith(suffix)) return null;
    const model = siteModel(host.slice(MODEL_HOST_PREFIX.length, -suffix.length));
    if (!model) return null;
    let content = this.modelContents.get(model.id);
    if (!content) {
      content = modelSampleContent(model, this.mediaPublicUrl);
      this.modelContents.set(model.id, content);
    }
    return {
      siteId: `${MODEL_HOST_PREFIX}${model.id}`,
      name: model.sample.name,
      trade: model.sample.trade,
      style: model.composition.style,
      font: model.font,
      primaryColor: siteColor(model.primaryColor),
      canonicalHost: host,
      publishedAt: null,
      retentionMonths: 36,
      content,
      multiPage: true,
      cityPages: true,
      preview: true,
    };
  }

  /**
   * Droit multipage de la formule effective (pas de droit sans paiement quand Stripe est
   * actif). Un changement de formule purge le cache du site (worker, stripe-sync).
   */
  private multiPage(site: Parameters<typeof sitePlan>[0]): boolean {
    return hasFeature(sitePlan(site, this.stripe !== null), 'multiPage');
  }

  /** Réservation en ligne ouverte : droit de la formule (Premium) et réglage activé. */
  private appointments(
    site: Parameters<typeof sitePlan>[0] & { appointmentSettings: { enabled: boolean } | null },
  ): boolean {
    return (
      site.appointmentSettings?.enabled === true &&
      hasFeature(sitePlan(site, this.stripe !== null), 'appointments')
    );
  }

  /** Droit aux pages par ville de la formule effective (Premium). */
  private cityPages(site: Parameters<typeof sitePlan>[0]): boolean {
    return hasFeature(sitePlan(site, this.stripe !== null), 'cityPages');
  }

  /**
   * Style rendu : un style Pro ou Premium hors de la formule effective (retour à une formule
   * inférieure) laisse place au style Essentiel du métier ; il revient avec la formule.
   */
  private style(
    site: Parameters<typeof sitePlan>[0] & { trade: string },
    style: SiteStyle,
  ): SiteStyle {
    return styleAllowed(style, sitePlan(site, this.stripe !== null))
      ? style
      : defaultComposition(site.trade).style;
  }
}
