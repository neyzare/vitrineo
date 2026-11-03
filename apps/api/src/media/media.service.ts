import { HeadObjectCommand } from '@aws-sdk/client-s3';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import { InjectQueue } from '@nestjs/bullmq';
import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '@weboria/server-prisma';
import { MEDIA_JOBS, mediaJobId, type ProcessMediaJob, QUEUES } from '@weboria/server-queues';
import { STORAGE_KEYS } from '@weboria/server-storage';
import {
  type CreateMediaUploadRequest,
  MEDIA_MAX_BYTES,
  MEDIA_UPLOADS_PER_HOUR,
  type MediaResponse,
  type MediaUploadResponse,
} from '@weboria/shared-types';
import type { Queue } from 'bullmq';
import { type Storage, STORAGE } from '../storage/storage.module';

/** Durée de validité du formulaire d'envoi présigné. */
const UPLOAD_EXPIRES_SECONDS = 10 * 60;

const MEDIA_SELECT = { id: true, status: true, url: true, width: true, height: true } as const;

/**
 * Envoi des photos : le navigateur envoie l'original directement au stockage (formulaire
 * présigné : clé, type et taille imposés), puis confirme ; le worker redimensionne. L'API ne
 * voit jamais le fichier. `siteId` vient toujours du SiteAccessGuard.
 */
@Injectable()
export class MediaService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(STORAGE) private readonly storage: Storage | null,
    @InjectQueue(QUEUES.media) private readonly queue: Queue<ProcessMediaJob>,
  ) {}

  get enabled(): boolean {
    return this.storage !== null;
  }

  async createUpload(
    siteId: string,
    request: CreateMediaUploadRequest,
  ): Promise<MediaUploadResponse> {
    const storage = this.requireStorage();
    const recent = await this.prisma.media.count({
      where: { siteId, createdAt: { gte: new Date(Date.now() - 60 * 60_000) } },
    });
    if (recent >= MEDIA_UPLOADS_PER_HOUR) {
      throw new HttpException(
        'Beaucoup de photos envoyées en peu de temps. Réessayez dans une heure.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const media = await this.prisma.media.create({
      data: { siteId, contentType: request.contentType, size: request.size },
      select: { id: true },
    });
    const upload = await createPresignedPost(storage.s3, {
      Bucket: storage.config.bucket,
      Key: STORAGE_KEYS.upload(siteId, media.id),
      Conditions: [
        // La taille annoncée (≤ MEDIA_MAX_BYTES, DTO) : `Media.size` est donc exacte.
        ['content-length-range', 1, request.size],
        ['eq', '$Content-Type', request.contentType],
      ],
      Fields: { 'Content-Type': request.contentType },
      Expires: UPLOAD_EXPIRES_SECONDS,
    });
    return {
      mediaId: media.id,
      upload: { url: upload.url, fields: upload.fields },
      expiresAt: new Date(Date.now() + UPLOAD_EXPIRES_SECONDS * 1000).toISOString(),
    };
  }

  /**
   * Le navigateur a envoyé le fichier : vérifie sa présence dans le stockage, puis confie le
   * traitement au worker. Idempotent (une seconde confirmation renvoie l'état courant) ; une
   * photo encore `PROCESSING` est remise en file, au cas où la première mise en file aurait
   * échoué (le `jobId` évite tout doublon).
   */
  async complete(siteId: string, mediaId: string): Promise<MediaResponse> {
    const storage = this.requireStorage();
    const media = await this.find(siteId, mediaId);
    if (media.status === 'PROCESSING') {
      await this.enqueue(siteId, mediaId);
      return media;
    }
    if (media.status !== 'UPLOADING') return media;

    try {
      const head = await storage.s3.send(
        new HeadObjectCommand({
          Bucket: storage.config.bucket,
          Key: STORAGE_KEYS.upload(siteId, mediaId),
        }),
      );
      if (!head.ContentLength || head.ContentLength > MEDIA_MAX_BYTES) throw new Error('taille');
    } catch {
      throw new BadRequestException('La photo n’a pas été reçue. Envoyez-la de nouveau.');
    }

    await this.prisma.media.updateMany({
      where: { id: mediaId, siteId, status: 'UPLOADING' },
      data: { status: 'PROCESSING' },
    });
    await this.enqueue(siteId, mediaId);
    return { ...media, status: 'PROCESSING' };
  }

  private async enqueue(siteId: string, mediaId: string): Promise<void> {
    await this.queue.add(MEDIA_JOBS.process, { siteId, mediaId }, { jobId: mediaJobId(mediaId) });
  }

  async find(siteId: string, mediaId: string): Promise<MediaResponse> {
    const media = await this.prisma.media.findUnique({
      where: { id_siteId: { id: mediaId, siteId } },
      select: MEDIA_SELECT,
    });
    if (!media) throw new NotFoundException('Photo introuvable.');
    return media;
  }

  private requireStorage(): Storage {
    if (!this.storage) {
      throw new ServiceUnavailableException(
        'L’envoi de photos n’est pas disponible pour le moment.',
      );
    }
    return this.storage;
  }
}
