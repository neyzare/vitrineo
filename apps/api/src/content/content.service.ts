import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma, PrismaService } from '@weboria/server-prisma';
import {
  cityPagesChanged,
  parseSiteContent,
  STOCK_IMAGES,
  stockMedia,
  type TradeId,
  SITE_CONTENT_VERSION,
  type SiteContent,
  structureChanged,
  structureIssues,
} from '@weboria/site-schema';
import {
  hasFeature,
  type PlanId,
  type EditorDraft,
  type EditorPublished,
  type PublishResponse,
  type SaveDraftResponse,
  SITE_EDITOR_ERRORS,
  SITE_STYLE_DETAILS,
  SITE_VERSIONS_KEPT,
  type SiteEditorResponse,
  type SiteStyle,
  type SiteVersionsResponse,
} from '@weboria/shared-types';
import { isUniqueViolation } from '../common/prisma-errors';
import { planRequired } from '../sites/feature.guard';
import { canonicalHostname, SITE_DOMAIN_SELECT } from '../sites/site-hosts';
import { type DraftInput, lockSite, nextVersion, SitePublisher } from './site-publisher.service';

export type { DraftInput } from './site-publisher.service';

const VERSION_SELECT = {
  id: true,
  version: true,
  status: true,
  schemaVersion: true,
  data: true,
  primaryColor: true,
  style: true,
  font: true,
  revision: true,
  publishedAt: true,
  updatedAt: true,
} satisfies Prisma.SiteContentSelect;

type VersionRow = Prisma.SiteContentGetPayload<{ select: typeof VERSION_SELECT }>;

/**
 * Éditeur « Mon site » : brouillon unique par site (enregistré automatiquement, verrou
 * optimiste par révision), publication en une transaction, historique et restauration.
 * `siteId` vient toujours du SiteAccessGuard.
 *
 * Invariants :
 * - au plus un brouillon par site (index unique partiel en base) ;
 * - un brouillon est toujours valide (`siteContentSchema`, images du dossier du site) : il
 *   est donc toujours affichable dans l'aperçu, et publiable ;
 * - mise en ligne par `SitePublisher` (règles partagées avec l'onboarding).
 * La typographie n'est pas encore modifiable ici : le brouillon garde celle en ligne.
 */
@Injectable()
export class ContentService {
  private readonly logger = new Logger(ContentService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly publisher: SitePublisher,
  ) {}

  async editor(
    siteId: string,
    uploadsEnabled: boolean,
    mediaPublicUrl?: string,
  ): Promise<SiteEditorResponse<SiteContent>> {
    const [site, draftRow] = await Promise.all([
      this.prisma.site.findUniqueOrThrow({
        where: { id: siteId },
        select: {
          status: true,
          trade: true,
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
      trade: site.trade,
      // Banque d'ambiance du métier (étape 22) : en-tête et services seulement.
      stockPhotos: mediaPublicUrl
        ? (STOCK_IMAGES[site.trade as TradeId] ?? []).map((image) =>
            stockMedia(mediaPublicUrl, image),
          )
        : [],
    };
  }

  /**
   * Enregistre le brouillon (enregistrement automatique). `revision` est celle que l'éditeur a
   * reçue : si le brouillon a changé entre-temps (autre onglet, publication), 409.
   */
  async saveDraft(
    siteId: string,
    input: DraftInput,
    revision: number,
    plan: PlanId | null,
  ): Promise<SaveDraftResponse> {
    const content = this.publisher.validate(siteId, input);
    const draft = await this.prisma.siteContent.findFirst({
      where: { siteId, status: 'DRAFT' },
      select: { id: true, revision: true, data: true, schemaVersion: true, style: true },
    });
    // Révision d'abord : un onglet périmé reçoit 409 (recharger), jamais un refus de formule.
    if (draft ? draft.revision !== revision : revision !== 0) throw staleDraft();

    // Style Pro ou Premium (étape 25) : seulement avec sa formule. Celui déjà en place reste
    // enregistrable après un retour à une formule inférieure (le rendu le remplace alors).
    const styleFeature = SITE_STYLE_DETAILS[input.style].feature;
    if (styleFeature && !hasFeature(plan, styleFeature)) {
      const current =
        draft?.style ??
        (await this.prisma.site.findUnique({ where: { id: siteId }, select: { style: true } }))
          ?.style;
      if (input.style !== current) throw planRequired(styleFeature);
    }

    // Structure (sections, ordre, dispositions, pages) : éditeur avancé, Premium (étape 23).
    // Sans ce droit, elle reste celle du brouillon, sinon de la version en ligne : un retour
    // en Pro garde la structure choisie en Premium, sans pouvoir la modifier. Les garde-fous
    // ne portent que sur une structure modifiée (un contenu ancien reste enregistrable).
    const reference = await this.structureReference(siteId, draft);
    if (!reference || structureChanged(reference, content)) {
      if (!hasFeature(plan, 'advancedEditor')) throw planRequired('advancedEditor');
      const issues = structureIssues(content, { leads: hasFeature(plan, 'leads') });
      if (issues.length) throw new BadRequestException(issues[0]);
    }
    // Pages par ville (Premium) : modifiées seulement avec le droit ; gardées telles quelles
    // après un retour à une formule inférieure (le rendu ne les sert plus).
    if (cityPagesChanged(reference, content) && !hasFeature(plan, 'cityPages')) {
      throw planRequired('cityPages');
    }
    const data = {
      data: content as Prisma.InputJsonValue,
      schemaVersion: SITE_CONTENT_VERSION,
      primaryColor: input.primaryColor,
      style: input.style,
    };

    try {
      if (draft) {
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

      const created = await this.prisma.$transaction(async (tx) => {
        // Même verrou que la publication et la restauration : numéro de version unique.
        await lockSite(tx, siteId);
        const version = await nextVersion(tx, siteId);
        const { font } = await tx.site.findUniqueOrThrow({
          where: { id: siteId },
          select: { font: true },
        });
        return tx.siteContent.create({
          data: { ...data, font, siteId, version, status: 'DRAFT', revision: 1 },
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
      const content = this.publisher.validate(siteId, {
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
      await this.publisher.putOnline(tx, siteId, draft.id, content, draft, publishedAt);
      return { version: draft.version, publishedAt: publishedAt.toISOString() };
    });
    await this.publisher.invalidateCache(siteId);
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
      const content = this.publisher.validate(siteId, {
        content: source.data,
        primaryColor: source.primaryColor,
        style: source.style,
      });
      await tx.siteContent.deleteMany({ where: { siteId, status: 'DRAFT' } });
      const copy = await this.publisher.publishNew(tx, siteId, content, source, source.version);
      return { version: copy.version, publishedAt: copy.publishedAt.toISOString() };
    });
    await this.publisher.invalidateCache(siteId);
    return published;
  }

  /**
   * Structure de référence : le brouillon, sinon la version en ligne (`null` s'il n'y a ni
   * l'un ni l'autre). Illisible : 503, comme l'ouverture de l'éditeur.
   */
  private async structureReference(
    siteId: string,
    draft: { data: Prisma.JsonValue; schemaVersion: number } | null,
  ): Promise<SiteContent | null> {
    const row =
      draft ??
      (
        await this.prisma.site.findUnique({
          where: { id: siteId },
          select: { publishedContent: { select: { data: true, schemaVersion: true } } },
        })
      )?.publishedContent;
    if (!row) return null;
    const parsed = parseSiteContent(row.data, row.schemaVersion);
    if (!parsed.success) {
      this.logger.error(`Contenu de référence du site ${siteId} illisible : ${parsed.error}`);
      throw new ServiceUnavailableException('Le contenu du site est momentanément illisible.');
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
