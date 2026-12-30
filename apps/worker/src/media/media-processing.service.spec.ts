import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  type S3Client,
} from '@aws-sdk/client-s3';
import { UnrecoverableError } from 'bullmq';
import sharp from 'sharp';
import { MAX_IMAGE_SIDE, MediaProcessingService } from './media-processing.service';

const JOB = { siteId: 'site-1', mediaId: 'media-1' };
const CONFIG = {
  region: 'us-east-1',
  bucket: 'weboria-media',
  accessKeyId: 'a',
  secretAccessKey: 's',
  forcePathStyle: true,
  publicUrl: 'https://media.weboria.fr/weboria-media',
};

/** Stockage en mémoire : répond aux commandes Get, Put et Delete. */
function fakeS3(objects: Map<string, Buffer>) {
  const sent: unknown[] = [];
  const send = vi.fn(async (command: unknown) => {
    sent.push(command);
    if (command instanceof GetObjectCommand) {
      const body = objects.get(command.input.Key ?? '');
      if (!body) throw Object.assign(new Error('absent'), { name: 'NoSuchKey' });
      return { Body: { transformToByteArray: async () => new Uint8Array(body) } };
    }
    if (command instanceof PutObjectCommand) {
      objects.set(command.input.Key ?? '', command.input.Body as Buffer);
      return {};
    }
    if (command instanceof DeleteObjectCommand) {
      objects.delete(command.input.Key ?? '');
      return {};
    }
    throw new Error('commande inattendue');
  });
  return { client: { send } as unknown as S3Client, sent };
}

function fakePrisma(status = 'PROCESSING') {
  return {
    media: {
      findUnique: vi.fn().mockResolvedValue({ status }),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
  };
}

/** JPEG 3000 × 2000 avec métadonnées EXIF (appareil, orientation). */
async function photo(): Promise<Buffer> {
  return sharp({ create: { width: 3000, height: 2000, channels: 3, background: '#0e7c66' } })
    .jpeg()
    .withMetadata({ exif: { IFD0: { Make: 'Appareil', Model: 'Secret' } } })
    .toBuffer();
}

describe('MediaProcessingService', () => {
  it('réduit la photo en WebP, retire les métadonnées, la publie et supprime l’original', async () => {
    const objects = new Map([['uploads/site-1/media-1', await photo()]]);
    const s3 = fakeS3(objects);
    const prisma = fakePrisma();
    const service = new MediaProcessingService(prisma as never, { config: CONFIG, s3: s3.client });

    await service.process(JOB);

    const image = objects.get('sites/site-1/media-1.webp');
    expect(image).toBeDefined();
    const meta = await sharp(image).metadata();
    expect(meta).toMatchObject({ format: 'webp', width: MAX_IMAGE_SIDE, height: 1067 });
    expect(meta.exif).toBeUndefined();
    expect(objects.has('uploads/site-1/media-1')).toBe(false);
    expect(prisma.media.updateMany).toHaveBeenCalledWith({
      where: { id: 'media-1', siteId: 'site-1', status: 'PROCESSING' },
      data: {
        status: 'READY',
        url: 'https://media.weboria.fr/weboria-media/sites/site-1/media-1.webp',
        width: MAX_IMAGE_SIDE,
        height: 1067,
      },
    });
  });

  it('refuse un fichier qui n’est pas une image acceptée, sans nouvelle tentative', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>');
    const objects = new Map([['uploads/site-1/media-1', svg]]);
    const prisma = fakePrisma();
    const service = new MediaProcessingService(prisma as never, {
      config: CONFIG,
      s3: fakeS3(objects).client,
    });

    await expect(service.process(JOB)).rejects.toBeInstanceOf(UnrecoverableError);
    expect(prisma.media.updateMany).toHaveBeenCalledWith({
      where: { id: 'media-1', siteId: 'site-1', status: 'PROCESSING' },
      data: { status: 'FAILED' },
    });
    expect([...objects.keys()].some((key) => key.startsWith('sites/'))).toBe(false);
  });

  it('n’ouvre jamais un SVG : son décodeur est désactivé', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>');
    await expect(sharp(svg).metadata()).rejects.toThrow(/unsupported image format/);
  });

  it('ne retraite pas une photo déjà prête (job rejoué)', async () => {
    const s3 = fakeS3(new Map());
    const service = new MediaProcessingService(fakePrisma('READY') as never, {
      config: CONFIG,
      s3: s3.client,
    });
    await service.process(JOB);
    expect(s3.sent).toEqual([]);
  });

  it('cherche la photo par identifiant ET site', async () => {
    const prisma = fakePrisma('READY');
    const service = new MediaProcessingService(prisma as never, null);
    await service.process(JOB);
    expect(prisma.media.findUnique).toHaveBeenCalledWith({
      where: { id_siteId: { id: 'media-1', siteId: 'site-1' } },
      select: { status: true },
    });
  });
});
