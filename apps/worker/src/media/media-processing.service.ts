import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  type S3Client,
} from '@aws-sdk/client-s3';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '@weboria/server-prisma';
import type { ProcessMediaJob } from '@weboria/server-queues';
import { publicObjectUrl, STORAGE_KEYS, type StorageConfig } from '@weboria/server-storage';
import { MEDIA_MAX_BYTES } from '@weboria/shared-types';
import { UnrecoverableError } from 'bullmq';
import sharp, { type OutputInfo } from 'sharp';

export const WORKER_STORAGE = Symbol('WORKER_STORAGE');

export interface WorkerStorage {
  config: StorageConfig;
  s3: S3Client;
}

/** Plus grand côté des images publiées (assez pour un héros plein écran). */
export const MAX_IMAGE_SIDE = 1600;
/** Au-delà (40 mégapixels), l'image est refusée : protège la mémoire du worker. */
const MAX_INPUT_PIXELS = 40_000_000;
/** Formats réellement acceptés, lus dans le fichier (le type annoncé par le navigateur ne suffit pas). */
const ACCEPTED_FORMATS = new Set(['jpeg', 'png', 'webp']);
// Seuls ces décodeurs sont actifs : un SVG (ou autre) déguisé en photo est refusé avant d'être
// lu par sa bibliothèque (faille librsvg GHSA-wq5f-xc86-pv6w). Réglage global au processus.
sharp.block({ operation: ['VipsForeignLoad'] });
sharp.unblock({
  operation: ['VipsForeignLoadJpeg', 'VipsForeignLoadPng', 'VipsForeignLoadWebp'],
});

/**
 * Traitement d'une photo envoyée : lecture de l'original (privé), vérification du format réel,
 * redressement selon l'EXIF, réduction à 1600 px, WebP. Les métadonnées (EXIF, position GPS,
 * appareil) ne sont pas recopiées : sharp les retire par défaut. L'image est publiée sous le
 * dossier du site, puis l'original est supprimé.
 *
 * Idempotent : une photo déjà traitée (ou en échec) n'est pas retraitée.
 */
@Injectable()
export class MediaProcessingService {
  private readonly logger = new Logger(MediaProcessingService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(WORKER_STORAGE) private readonly storage: WorkerStorage | null,
  ) {}

  async process({ siteId, mediaId }: ProcessMediaJob): Promise<void> {
    const media = await this.prisma.media.findUnique({
      where: { id_siteId: { id: mediaId, siteId } },
      select: { status: true },
    });
    if (media?.status !== 'PROCESSING') return;
    if (!this.storage) throw new Error('Stockage non configuré (S3_*).');
    const { config, s3 } = this.storage;
    const uploadKey = STORAGE_KEYS.upload(siteId, mediaId);

    const original = await this.download(s3, config.bucket, uploadKey);
    if (!original) return this.fail(siteId, mediaId, 'original introuvable');
    if (original.length > MEDIA_MAX_BYTES) return this.fail(siteId, mediaId, 'trop lourde');

    let image: { data: Buffer; info: OutputInfo };
    try {
      const input = sharp(original, { limitInputPixels: MAX_INPUT_PIXELS });
      const { format } = await input.metadata();
      if (!format || !ACCEPTED_FORMATS.has(format)) {
        return this.fail(siteId, mediaId, `format ${format ?? 'inconnu'}`);
      }
      image = await input
        .rotate()
        .resize({
          width: MAX_IMAGE_SIDE,
          height: MAX_IMAGE_SIDE,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .webp({ quality: 80 })
        .toBuffer({ resolveWithObject: true });
    } catch (error) {
      return this.fail(siteId, mediaId, `image illisible (${String(error)})`);
    }

    const key = STORAGE_KEYS.image(siteId, mediaId);
    await s3.send(
      new PutObjectCommand({
        Bucket: config.bucket,
        Key: key,
        Body: image.data,
        ContentType: 'image/webp',
        // Nom unique par photo : jamais modifiée, gardée en cache indéfiniment.
        CacheControl: 'public, max-age=31536000, immutable',
      }),
    );
    await this.prisma.media.updateMany({
      where: { id: mediaId, siteId, status: 'PROCESSING' },
      data: {
        status: 'READY',
        url: publicObjectUrl(config, key),
        width: image.info.width,
        height: image.info.height,
      },
    });
    // Au mieux : la règle d'expiration du bucket supprime de toute façon les originaux.
    await s3
      .send(new DeleteObjectCommand({ Bucket: config.bucket, Key: uploadKey }))
      .catch((error: unknown) =>
        this.logger.warn(`Original ${uploadKey} gardé : ${String(error)}`),
      );
  }

  /** Échec définitif (nouvelle tentative inutile, ou tentatives épuisées). */
  async markFailed(siteId: string, mediaId: string): Promise<void> {
    await this.prisma.media.updateMany({
      where: { id: mediaId, siteId, status: 'PROCESSING' },
      data: { status: 'FAILED' },
    });
  }

  private async fail(siteId: string, mediaId: string, reason: string): Promise<never> {
    this.logger.warn(`Photo ${mediaId} (site ${siteId}) refusée : ${reason}`);
    await this.markFailed(siteId, mediaId);
    throw new UnrecoverableError(reason);
  }

  /** Contenu de l'original, ou `null` s'il n'existe pas (jamais envoyé, déjà expiré). */
  private async download(s3: S3Client, bucket: string, key: string): Promise<Buffer | null> {
    try {
      const object = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
      if (!object.Body) return null;
      return Buffer.from(await object.Body.transformToByteArray());
    } catch (error) {
      if ((error as { name?: string }).name === 'NoSuchKey') return null;
      throw error;
    }
  }
}
