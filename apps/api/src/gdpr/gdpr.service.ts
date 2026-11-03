import { GetObjectCommand, NoSuchKey } from '@aws-sdk/client-s3';
import { InjectQueue } from '@nestjs/bullmq';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '@weboria/server-prisma';
import {
  DATA_EXPORT_STALE_MS,
  type DeleteSiteJob,
  type ExportDataJob,
  PRIVACY_JOBS,
  privacyJobId,
  QUEUES,
} from '@weboria/server-queues';
import { STORAGE_KEYS } from '@weboria/server-storage';
import { type DataExportItem, SETTINGS_ERRORS } from '@weboria/shared-types';
import type { Queue } from 'bullmq';
import type { Readable } from 'node:stream';
import { PasswordHasher } from '../auth/password-hasher.service';
import { toExportItem } from '../settings/settings.service';
import { SiteCacheService } from '../site-cache/site-cache.service';
import { STORAGE, type Storage } from '../storage/storage.module';

/** Au plus un export par site et par tranche de 10 minutes. */
const EXPORT_COOLDOWN_MS = 10 * 60_000;

export interface ExportDownload {
  stream: Readable;
  size: number | null;
  filename: string;
}

/**
 * Droits RGPD du propriétaire d'un site : export complet de ses données et suppression de
 * son compte. L'API enregistre la demande et enfile ; le worker fait le travail (file
 * `privacy`). `siteId` vient toujours du SiteAccessGuard.
 */
/** Connexion Google récente exigée pour supprimer un compte sans mot de passe. */
const REAUTH_WINDOW_MS = 15 * 60_000;

@Injectable()
export class GdprService {
  private readonly logger = new Logger(GdprService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: SiteCacheService,
    @Inject(STORAGE) private readonly storage: Storage | null,
    @InjectQueue(QUEUES.privacy) private readonly queue: Queue<ExportDataJob | DeleteSiteJob>,
    private readonly passwords: PasswordHasher,
  ) {}

  async requestExport(siteId: string, userId: string, now = new Date()): Promise<DataExportItem> {
    if (!this.storage) {
      throw new ServiceUnavailableException(
        'L’export des données est indisponible pour le moment.',
      );
    }
    const last = await this.prisma.dataExport.findFirst({
      where: { siteId },
      orderBy: { createdAt: 'desc' },
      select: { status: true, createdAt: true },
    });
    const age = last ? now.getTime() - last.createdAt.getTime() : Infinity;
    if (last?.status === 'PENDING' && age < DATA_EXPORT_STALE_MS) {
      throw new ConflictException({
        message: 'Un export est déjà en préparation. Vous recevrez un e-mail dès qu’il sera prêt.',
        code: SETTINGS_ERRORS.exportPending,
      });
    }
    if (age < EXPORT_COOLDOWN_MS) {
      throw new ConflictException('Un export vient d’être fait. Réessayez dans quelques minutes.');
    }

    const created = await this.prisma.dataExport.create({
      data: { siteId, requestedById: userId, createdAt: now },
      select: { id: true, status: true, size: true, createdAt: true, expiresAt: true },
    });
    await this.queue.add(
      PRIVACY_JOBS.exportData,
      { siteId, exportId: created.id },
      { jobId: privacyJobId.exportData(created.id) },
    );
    return toExportItem(created);
  }

  /** Archive prête et non expirée, lue dans le stockage privé et relayée telle quelle. */
  async download(siteId: string, exportId: string, now = new Date()): Promise<ExportDownload> {
    const row = await this.prisma.dataExport.findFirst({
      where: { id: exportId, siteId, status: 'READY', expiresAt: { gt: now } },
      select: { id: true, size: true, createdAt: true },
    });
    const gone = new NotFoundException('Cet export n’est plus disponible.');
    if (!row || !this.storage) throw gone;
    const object = await this.storage.s3
      .send(
        new GetObjectCommand({
          Bucket: this.storage.config.bucket,
          Key: STORAGE_KEYS.dataExport(siteId, row.id),
        }),
      )
      .catch((error: unknown) => {
        if (error instanceof NoSuchKey) throw gone;
        throw error;
      });
    if (!object.Body) throw gone;
    return {
      stream: object.Body as Readable,
      size: object.ContentLength ?? row.size,
      filename: `weboria-donnees-${row.createdAt.toISOString().slice(0, 10)}.zip`,
    };
  }

  /**
   * Suppression du compte, confirmée par le nom du site recopié. Le site est fermé dans la
   * même requête (hors ligne, invisible du tableau de bord) ; le worker résilie l'abonnement
   * et efface fichiers et données. Si la mise en file échoue, la tâche de nuit reprend la
   * suppression (`deletionRequestedAt`).
   */
  /**
   * Nouvelle authentification avant une suppression irréversible : une session volée ne
   * suffit pas. Mot de passe pour un compte qui en a un ; sinon (compte Google seul),
   * connexion de moins de 15 minutes.
   */
  private async assertRecentAuthentication(
    reauth: { userId: string; sessionId: string; password?: string },
    now: Date,
  ): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: reauth.userId },
      select: { passwordHash: true },
    });
    if (user.passwordHash) {
      const valid = await this.passwords.verifyOrWaste(user.passwordHash, reauth.password ?? '');
      if (!valid) throw new ForbiddenException('Mot de passe incorrect.');
      return;
    }
    const session = await this.prisma.session.findUnique({
      where: { id: reauth.sessionId },
      select: { createdAt: true },
    });
    if (!session || now.getTime() - session.createdAt.getTime() > REAUTH_WINDOW_MS) {
      throw new ForbiddenException({
        message: 'Par sécurité, reconnectez-vous avec Google, puis confirmez la suppression.',
        code: SETTINGS_ERRORS.reauthRequired,
      });
    }
  }

  async requestDeletion(
    siteId: string,
    confirmation: string,
    reauth: { userId: string; sessionId: string; password?: string },
    now = new Date(),
  ): Promise<void> {
    const site = await this.prisma.site.findUniqueOrThrow({
      where: { id: siteId },
      select: { name: true },
    });
    if (normalizeName(confirmation) !== normalizeName(site.name)) {
      throw new BadRequestException('Recopiez exactement le nom de votre site pour confirmer.');
    }
    await this.assertRecentAuthentication(reauth, now);
    // L'archive ne serait plus téléchargeable une fois le site fermé : on attend qu'elle soit prête.
    const pendingExport = await this.prisma.dataExport.count({
      where: {
        siteId,
        status: 'PENDING',
        createdAt: { gt: new Date(now.getTime() - DATA_EXPORT_STALE_MS) },
      },
    });
    if (pendingExport) {
      throw new ConflictException({
        message:
          'Un export de vos données est en préparation. Téléchargez-le avant de supprimer votre compte.',
        code: SETTINGS_ERRORS.deletionExportPending,
      });
    }
    const { count } = await this.prisma.site.updateMany({
      where: { id: siteId, status: { not: 'CLOSED' } },
      data: { status: 'CLOSED', deletionRequestedAt: now, cachePurgePendingSince: now },
    });
    if (!count) throw new NotFoundException();

    // Le site est déjà fermé : aucune erreur ne doit plus remonter à l'utilisateur. Le cache
    // est rattrapé par l'outbox (`cachePurgePendingSince`), la suppression par la tâche de nuit.
    try {
      await this.cache.invalidate(siteId);
    } catch (error) {
      this.logger.error(`Cache du site ${siteId} non invalidé : ${String(error)}`);
    }
    try {
      await this.queue.add(
        PRIVACY_JOBS.deleteSite,
        { siteId },
        { jobId: privacyJobId.deleteSite(siteId) },
      );
    } catch (error) {
      this.logger.error(`Suppression du site ${siteId} non planifiée : ${String(error)}`);
    }
  }
}

/** Comparaison tolérante aux espaces et à la casse ; les accents comptent. */
function normalizeName(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('fr-FR');
}
