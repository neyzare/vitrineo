import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@weboria/server-prisma';
import {
  contentIssues,
  mediaHostMatcher,
  placedMedia,
  stockMediaMatcher,
  parseSiteContent,
  SITE_CONTENT_VERSION,
  type SiteContent,
} from '@weboria/site-schema';
import {
  AVAILABLE_SITE_STYLES,
  contrastWithWhite,
  HEX_COLOR,
  SITE_VERSIONS_KEPT,
  type SiteFont,
  type SiteStyle,
} from '@weboria/shared-types';
import type { ApiEnv } from '../config/env';
import { SiteCacheService } from '../site-cache/site-cache.service';

/** Apparence d'une version, recopiée sur le site à la publication. */
export interface SiteLook {
  primaryColor: string;
  style: SiteStyle;
  font: SiteFont;
}

/** Contenu et apparence soumis (éditeur, onboarding), avant validation. */
export interface DraftInput {
  content: unknown;
  primaryColor: string;
  style: SiteStyle;
}

/**
 * Mise en ligne des versions d'un site, partagée par l'éditeur « Mon site » et l'onboarding :
 * mêmes règles de validation, même verrou, même outbox de purge du cache.
 *
 * Invariants (docs/architecture/editeur.md) :
 * - la version en ligne est la seule au statut PUBLISHED, désignée par `Site.publishedContentId` ;
 * - une publication à la fois par site (`lockSite`), numéros de version uniques ;
 * - après chaque publication, le cache du site est invalidé (Redis, puis CDN par le worker).
 */
@Injectable()
export class SitePublisher {
  private readonly logger = new Logger(SitePublisher.name);
  private readonly mediaPublicUrl: string | undefined;

  constructor(
    private readonly cache: SiteCacheService,
    config: ConfigService<ApiEnv, true>,
  ) {
    this.mediaPublicUrl = config.get('S3_PUBLIC_URL', { infer: true });
  }

  /**
   * Contenu validé par `siteContentSchema` (valeurs normalisées), images du dossier du site
   * uniquement, apparence utilisable. 400 avec les erreurs par champ sinon.
   */
  validate(siteId: string, input: DraftInput): SiteContent {
    const parsed = parseSiteContent(input.content, SITE_CONTENT_VERSION);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'Le contenu contient des erreurs. Corrigez les champs signalés.',
        issues: contentIssues(input.content),
      });
    }
    // Photos du client (dossier du site) partout ; banque d'ambiance seulement dans l'en-tête et
    // les services, jamais dans la galerie (« Nos réalisations ») ni pour le logo.
    const own = mediaHostMatcher(this.mediaPublicUrl, siteId);
    const stock = stockMediaMatcher(this.mediaPublicUrl);
    const { ambiance, gallery } = placedMedia(parsed.data);
    const logo = parsed.data.business.logo;
    if (
      ambiance.some((m) => !own(m.url) && !stock(m.url)) ||
      [...gallery, ...(logo ? [logo] : [])].some((m) => !own(m.url))
    ) {
      throw new BadRequestException(
        'Une photo ne vient pas de votre espace : envoyez-la de nouveau.',
      );
    }
    if (!HEX_COLOR.test(input.primaryColor) || contrastWithWhite(input.primaryColor) < 4.5) {
      throw new BadRequestException(
        'Couleur trop claire : le texte blanc ne serait pas lisible dessus.',
      );
    }
    if (!AVAILABLE_SITE_STYLES.includes(input.style)) {
      throw new BadRequestException('Ce style n’est pas encore disponible.');
    }
    return parsed.data;
  }

  /**
   * Publie une nouvelle version (transaction en cours, site verrouillé par l'appelant) :
   * restauration d'une version, ou première mise en ligne à l'onboarding.
   */
  async publishNew(
    tx: Prisma.TransactionClient,
    siteId: string,
    content: SiteContent,
    look: SiteLook,
    restoredFromVersion?: number,
  ): Promise<{ version: number; publishedAt: Date }> {
    const publishedAt = new Date();
    const created = await tx.siteContent.create({
      data: {
        siteId,
        version: await nextVersion(tx, siteId),
        status: 'PUBLISHED',
        schemaVersion: SITE_CONTENT_VERSION,
        data: content as Prisma.InputJsonValue,
        primaryColor: look.primaryColor,
        style: look.style,
        font: look.font,
        restoredFromVersion,
        publishedAt,
      },
      select: { id: true, version: true },
    });
    await this.putOnline(tx, siteId, created.id, content, look, publishedAt);
    return { version: created.version, publishedAt };
  }

  /**
   * Met une version en ligne (transaction en cours) : archive l'ancienne, recopie l'apparence
   * et le nom sur le site, note la purge du cache à faire (outbox), élague l'historique.
   */
  async putOnline(
    tx: Prisma.TransactionClient,
    siteId: string,
    contentId: string,
    content: SiteContent,
    look: SiteLook,
    publishedAt: Date,
  ): Promise<void> {
    await tx.siteContent.updateMany({
      where: { siteId, status: 'PUBLISHED', id: { not: contentId } },
      data: { status: 'ARCHIVED' },
    });
    await tx.site.update({
      where: { id: siteId },
      data: {
        publishedContentId: contentId,
        name: content.business.name,
        primaryColor: look.primaryColor,
        style: look.style,
        font: look.font,
        cachePurgePendingSince: publishedAt,
      },
    });
    const old = await tx.siteContent.findMany({
      where: { siteId, status: 'ARCHIVED' },
      orderBy: { version: 'desc' },
      skip: SITE_VERSIONS_KEPT - 1,
      select: { id: true },
    });
    if (old.length) {
      await tx.siteContent.deleteMany({
        where: { siteId, id: { in: old.map((row) => row.id) } },
      });
    }
  }

  /**
   * Invalidation après commit : la version est déjà en ligne, une erreur ici ne doit pas faire
   * croire à un échec. L'outbox (`Site.cachePurgePendingSince`) rattrape la purge.
   * `hostnames` : hôtes à purger en plus des domaines actuels du site.
   */
  async invalidateCache(siteId: string, hostnames: string[] = []): Promise<void> {
    try {
      await this.cache.invalidate(siteId, hostnames);
    } catch (error) {
      this.logger.error(`Invalidation du cache du site ${siteId} impossible : ${String(error)}`);
    }
  }
}

/** Numéro de la prochaine version du site (unique par site : une course donne P2002). */
export async function nextVersion(tx: Prisma.TransactionClient, siteId: string): Promise<number> {
  const { _max } = await tx.siteContent.aggregate({ where: { siteId }, _max: { version: true } });
  return (_max.version ?? 0) + 1;
}

/** Une publication à la fois par site : verrou sur la ligne du site jusqu'à la fin de la transaction. */
export async function lockSite(tx: Prisma.TransactionClient, siteId: string): Promise<void> {
  await tx.$queryRaw(Prisma.sql`SELECT 1 FROM "Site" WHERE "id" = ${siteId}::uuid FOR UPDATE`);
}
