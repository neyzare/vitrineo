import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, PrismaService } from '@vitrio/server-prisma';
import {
  contentIssues,
  contentMedia,
  mediaHostMatcher,
  parseSiteContent,
  SITE_CONTENT_VERSION,
  type SiteContent,
} from '@vitrio/site-schema';
import {
  AVAILABLE_SITE_STYLES,
  contrastWithWhite,
  type EditorDraft,
  type EditorPublished,
  HEX_COLOR,
  type PublishResponse,
  type SaveDraftResponse,
  SITE_EDITOR_ERRORS,
  SITE_VERSIONS_KEPT,
  type SiteEditorResponse,
  type SiteStyle,
  type SiteVersionsResponse,
} from '@vitrio/shared-types';
import { isUniqueViolation } from '../common/prisma-errors';
import type { ApiEnv } from '../config/env';
import { SiteCacheService } from '../site-cache/site-cache.service';
import { canonicalHostname, SITE_DOMAIN_SELECT } from '../sites/site-hosts';

const VERSION_SELECT = {
  id: true,
  version: true,
  status: true,
  schemaVersion: true,
  data: true,
  primaryColor: true,
  style: true,
  revision: true,
  publishedAt: true,
  updatedAt: true,
} satisfies Prisma.SiteContentSelect;

type VersionRow = Prisma.SiteContentGetPayload<{ select: typeof VERSION_SELECT }>;

/** Contenu et apparence soumis par l'éditeur, avant validation. */
export interface DraftInput {
  content: unknown;
  primaryColor: string;
  style: SiteStyle;
}

/**
 * Éditeur « Mon site » : brouillon unique par site (enregistré automatiquement, verrou
 * optimiste par révision), publication en une transaction, historique et restauration.
 * `siteId` vient toujours du SiteAccessGuard.
 *
 * Invariants :
 * - au plus un brouillon par site (index unique partiel en base) ;
 * - un brouillon est toujours valide (`siteContentSchema`, images du dossier du site) : il
 *   est donc toujours affichable dans l'aperçu, et publiable ;
 * - la version en ligne est la seule au statut PUBLISHED, désignée par `Site.publishedContentId` ;
 * - après chaque publication, le cache du site est invalidé (Redis, puis CDN par le worker).
 */
@Injectable()
export class ContentService {
  private readonly logger = new Logger(ContentService.name);
  private readonly mediaPublicUrl: string | undefined;

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: SiteCacheService,
    config: ConfigService<ApiEnv, true>,
  ) {
    this.mediaPublicUrl = config.get('S3_PUBLIC_URL', { infer: true });
  }

  async editor(siteId: string, uploadsEnabled: boolean): Promise<SiteEditorResponse<SiteContent>> {
    const [site, draftRow] = await Promise.all([
      this.prisma.site.findUniqueOrThrow({
        where: { id: siteId },
        select: {
          status: true,
          publishedContent: { select: VERSION_SELECT },
          domains: { select: SITE_DOMAIN_SELECT },
        },
      }),
      this.prisma.siteContent.findFirst({
        where: { siteId, status: 'DRAFT' },
        select: VERSION_SELECT,
      }),
    ]);

    const published = site.publishedContent ? this.toPublished(site.publishedContent) : null;
    let draft: EditorDraft<SiteContent>;
    if (draftRow) {
      draft = {
        ...this.toState(draftRow),
        revision: draftRow.revision,
        updatedAt: draftRow.updatedAt.toISOString(),
      };
    } else if (published) {
      // Pas de brouillon : l'éditeur part de la version en ligne (créé au premier enregistrement).
      draft = {
        content: published.content,
        primaryColor: published.primaryColor,
        style: published.style,
        revision: 0,
        updatedAt: null,
      };
    } else {
      // Le premier contenu est créé à l'onboarding (étape 10).
      throw new NotFoundException('Le contenu de ce site n’est pas encore créé.');
    }

    const primaryHost = canonicalHostname(site.domains);
    return {
      draft,
      published,
      status: {
        siteStatus: site.status,
        online: site.status === 'ACTIVE' && !!published && !!primaryHost,
        primaryHost,
        // Un domaine n'est actif (servi) qu'une fois son certificat en place (étape 12).
        sslActive: !!primaryHost,
      },
      uploadsEnabled,
    };
  }

  /**
   * Enregistre le brouillon (enregistrement automatique). `revision` est celle que l'éditeur a
   * reçue : si le brouillon a changé entre-temps (autre onglet, publication), 409.
   */
  async saveDraft(siteId: string, input: DraftInput, revision: number): Promise<SaveDraftResponse> {
    const content = this.validate(siteId, input);
    const data = {
      data: content as Prisma.InputJsonValue,
      schemaVersion: SITE_CONTENT_VERSION,
      primaryColor: input.primaryColor,
      style: input.style,
    };

    try {
      const draft = await this.prisma.siteContent.findFirst({
        where: { siteId, status: 'DRAFT' },
        select: { id: true, revision: true },
      });
      if (draft) {
        if (draft.revision !== revision) throw staleDraft();
        // Condition sur la révision dans l'écriture même : deux enregistrements simultanés ne
        // peuvent pas réussir tous les deux.
        const updated = await this.prisma.siteContent.updateManyAndReturn({
          where: { id: draft.id, siteId, status: 'DRAFT', revision },
          data: { ...data, revision: { increment: 1 } },
          select: { revision: true, updatedAt: true },
        });
        const row = updated[0];
        if (!row) throw staleDraft();
        return { revision: row.revision, updatedAt: row.updatedAt.toISOString() };
      }

      if (revision !== 0) throw staleDraft();
      const created = await this.prisma.$transaction(async (tx) => {
        // Même verrou que la publication et la restauration : numéro de version unique.
        await lockSite(tx, siteId);
        const version = await nextVersion(tx, siteId);
        return tx.siteContent.create({
          data: { ...data, siteId, version, status: 'DRAFT', revision: 1 },
          select: { revision: true, updatedAt: true },
        });
      });
      return { revision: created.revision, updatedAt: created.updatedAt.toISOString() };
    } catch (error) {
      // Brouillon créé au même instant par un autre onglet (un seul brouillon par site).
      if (isUniqueViolation(error)) throw staleDraft();
      throw error;
    }
  }

  /** Publie le brouillon tel que l'éditeur l'a vu (`revision`), puis invalide le cache. */
  async publish(siteId: string, revision: number): Promise<PublishResponse> {
    const published = await this.prisma.$transaction(async (tx) => {
      await lockSite(tx, siteId);
      const draft = await tx.siteContent.findFirst({
        where: { siteId, status: 'DRAFT' },
        select: VERSION_SELECT,
      });
      if (!draft) {
        throw new ConflictException({
          message: 'Aucune modification à publier.',
          code: SITE_EDITOR_ERRORS.nothingToPublish,
        });
      }
      if (draft.revision !== revision) throw staleDraft();
      // Validé à l'enregistrement, et de nouveau ici : le format ou les règles ont pu changer.
      const content = this.validate(siteId, {
        content: draft.data,
        primaryColor: draft.primaryColor,
        style: draft.style,
      });
      const publishedAt = new Date();
      // Révision vérifiée dans l'écriture même : un enregistrement arrivé entre la lecture et
      // ici (autre onglet) n'est pas écrasé par le contenu lu plus haut.
      const { count } = await tx.siteContent.updateMany({
        where: { id: draft.id, siteId, status: 'DRAFT', revision },
        data: { status: 'PUBLISHED', publishedAt, data: content as Prisma.InputJsonValue },
      });
      if (count !== 1) throw staleDraft();
      await this.putOnline(tx, siteId, draft.id, content, draft, publishedAt);
      return { version: draft.version, publishedAt: publishedAt.toISOString() };
    });
    await this.invalidateCache(siteId);
    return published;
  }

  async versions(siteId: string): Promise<SiteVersionsResponse> {
    const rows = await this.prisma.siteContent.findMany({
      where: { siteId, status: { in: ['PUBLISHED', 'ARCHIVED'] }, publishedAt: { not: null } },
      orderBy: { version: 'desc' },
      take: SITE_VERSIONS_KEPT,
      select: { version: true, status: true, publishedAt: true, restoredFromVersion: true },
    });
    return {
      items: rows.map((row) => ({
        version: row.version,
        status: row.status === 'PUBLISHED' ? 'PUBLISHED' : 'ARCHIVED',
        publishedAt: (row.publishedAt ?? new Date(0)).toISOString(),
        restoredFromVersion: row.restoredFromVersion,
      })),
    };
  }

  /**
   * Remet en ligne une version précédente : une nouvelle version (copie, avec son apparence)
   * est publiée, l'historique reste linéaire. Le brouillon en cours est abandonné (l'éditeur
   * le signale avant de confirmer).
   */
  async restore(siteId: string, version: number): Promise<PublishResponse> {
    const published = await this.prisma.$transaction(async (tx) => {
      await lockSite(tx, siteId);
      const source = await tx.siteContent.findUnique({
        where: { siteId_version: { siteId, version } },
        select: VERSION_SELECT,
      });
      if (!source || source.status === 'DRAFT' || !source.publishedAt) {
        throw new NotFoundException('Version introuvable.');
      }
      if (source.status === 'PUBLISHED') {
        throw new BadRequestException('Cette version est déjà en ligne.');
      }
      const content = this.validate(siteId, {
        content: source.data,
        primaryColor: source.primaryColor,
        style: source.style,
      });
      await tx.siteContent.deleteMany({ where: { siteId, status: 'DRAFT' } });
      const publishedAt = new Date();
      const copy = await tx.siteContent.create({
        data: {
          siteId,
          version: await nextVersion(tx, siteId),
          status: 'PUBLISHED',
          schemaVersion: SITE_CONTENT_VERSION,
          data: content as Prisma.InputJsonValue,
          primaryColor: source.primaryColor,
          style: source.style,
          restoredFromVersion: source.version,
          publishedAt,
        },
        select: { id: true, version: true },
      });
      await this.putOnline(tx, siteId, copy.id, content, source, publishedAt);
      return { version: copy.version, publishedAt: publishedAt.toISOString() };
    });
    await this.invalidateCache(siteId);
    return published;
  }

  /**
   * Invalidation après commit : la version est déjà en ligne, une erreur ici ne doit pas faire
   * croire à un échec. L'outbox (`Site.cachePurgePendingSince`) rattrape la purge.
   */
  private async invalidateCache(siteId: string): Promise<void> {
    try {
      await this.cache.invalidate(siteId);
    } catch (error) {
      this.logger.error(`Invalidation du cache du site ${siteId} impossible : ${String(error)}`);
    }
  }

  /**
   * Met une version en ligne (transaction en cours) : archive l'ancienne, recopie l'apparence
   * et le nom sur le site, note la purge du cache à faire (outbox), élague l'historique.
   */
  private async putOnline(
    tx: Prisma.TransactionClient,
    siteId: string,
    contentId: string,
    content: SiteContent,
    look: { primaryColor: string; style: SiteStyle },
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
   * Contenu validé par `siteContentSchema` (valeurs normalisées), images du dossier du site
   * uniquement, apparence utilisable. 400 avec les erreurs par champ sinon.
   */
  private validate(siteId: string, input: DraftInput): SiteContent {
    const parsed = parseSiteContent(input.content, SITE_CONTENT_VERSION);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'Le contenu contient des erreurs. Corrigez les champs signalés.',
        issues: contentIssues(input.content),
      });
    }
    const allowed = mediaHostMatcher(this.mediaPublicUrl, siteId);
    if (contentMedia(parsed.data).some((media) => !allowed(media.url))) {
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
      throw new BadRequestException('Ce modèle n’est pas encore disponible.');
    }
    return parsed.data;
  }

  private toState(row: VersionRow): {
    content: SiteContent;
    primaryColor: string;
    style: SiteStyle;
  } {
    const parsed = parseSiteContent(row.data, row.schemaVersion);
    if (!parsed.success) {
      this.logger.error(`Version ${row.id} illisible : ${parsed.error}`);
      throw new ServiceUnavailableException('Le contenu du site est momentanément illisible.');
    }
    return { content: parsed.data, primaryColor: row.primaryColor, style: row.style };
  }

  private toPublished(row: VersionRow): EditorPublished<SiteContent> {
    return {
      ...this.toState(row),
      version: row.version,
      publishedAt: (row.publishedAt ?? row.updatedAt).toISOString(),
    };
  }
}

function staleDraft(): ConflictException {
  return new ConflictException({
    message: 'Votre site a été modifié dans un autre onglet. Rechargez la page pour continuer.',
    code: SITE_EDITOR_ERRORS.staleDraft,
  });
}

/** Numéro de la prochaine version du site (unique par site : une course donne P2002). */
async function nextVersion(tx: Prisma.TransactionClient, siteId: string): Promise<number> {
  const { _max } = await tx.siteContent.aggregate({ where: { siteId }, _max: { version: true } });
  return (_max.version ?? 0) + 1;
}

/** Une publication à la fois par site : verrou sur la ligne du site jusqu'à la fin de la transaction. */
async function lockSite(tx: Prisma.TransactionClient, siteId: string): Promise<void> {
  await tx.$queryRaw(Prisma.sql`SELECT 1 FROM "Site" WHERE "id" = ${siteId}::uuid FOR UPDATE`);
}
