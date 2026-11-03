import { InjectQueue } from '@nestjs/bullmq';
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
  AI_JOBS,
  type GenerateCityPagesJob,
  generateCityPagesOptions,
  QUEUES,
} from '@weboria/server-queues';
import {
  CITY_PAGES_MAX,
  type CityPage,
  cityPagesInput,
  cityPagesOutputSchema,
  citySlug,
  parseSiteContent,
  withSlugs,
} from '@weboria/site-schema';
import type { CityPagesGenerationResponse } from '@weboria/shared-types';
import { ConfigService } from '@nestjs/config';
import type { Queue } from 'bullmq';
import type { ApiEnv } from '../config/env';
import { isUniqueViolation } from '../common/prisma-errors';

/** Rédactions de pages par ville par jour et par site (coût de l'IA). */
export const CITY_PAGES_DAILY_RUNS = 5;
/** Au-delà, une rédaction encore en file ou en cours est considérée perdue. */
const GENERATION_TIMEOUT_MS = 15 * 60_000;

/**
 * Pages par ville (Premium) : rédaction par l'IA (file `ai`, worker), suivie par l'éditeur
 * qui verse les pages dans le brouillon. `siteId` vient toujours du SiteAccessGuard.
 */
@Injectable()
export class CityPagesService {
  private readonly logger = new Logger(CityPagesService.name);

  private readonly dailyLimit: number;

  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(QUEUES.ai) private readonly queue: Queue<GenerateCityPagesJob>,
    config: ConfigService<ApiEnv, true>,
  ) {
    this.dailyLimit = config.get('CITY_PAGES_DAILY_LIMIT', { infer: true });
  }

  async request(siteId: string, cities: string[]): Promise<CityPagesGenerationResponse<CityPage>> {
    // Villes dédoublonnées par adresse ; une ville sans adresse possible est refusée.
    const unique = new Map<string, string>();
    for (const city of cities.map((value) => value.trim())) {
      const slug = citySlug(city);
      if (!slug) throw new BadRequestException(`Nom de ville invalide : « ${city} ».`);
      if (!unique.has(slug)) unique.set(slug, city);
    }
    if (unique.size > CITY_PAGES_MAX) {
      throw new BadRequestException(`${CITY_PAGES_MAX} villes au plus.`);
    }

    await this.expireLost(siteId);
    const active = await this.prisma.cityPagesGeneration.findFirst({
      where: { siteId, status: { in: ['QUEUED', 'RUNNING'] } },
      select: { id: true },
    });
    if (active) return this.generation(siteId, active.id);
    if ((await this.remainingToday(siteId)) <= 0) {
      throw new ConflictException(
        'Vous avez utilisé les rédactions du jour. Réessayez demain, ou rédigez vos pages vous-même.',
      );
    }
    // Coupe-circuit global (coût de l'IA) : un simple compteur, qui ne renvoie aucune donnée
    // d'un autre site (exception assumée au filtre `siteId`, comme à l'inscription).
    const today = await this.prisma.cityPagesGeneration.count({
      where: { createdAt: { gte: startOfUtcDay() }, NOT: { status: 'FAILED', attempts: 0 } },
    });
    if (today >= this.dailyLimit) {
      throw new ConflictException(
        'La rédaction automatique est très demandée aujourd’hui. Réessayez demain, ou rédigez vos pages vous-même.',
      );
    }

    const { content, trade } = await this.currentContent(siteId);
    let generationId: string;
    try {
      ({ id: generationId } = await this.prisma.cityPagesGeneration.create({
        data: {
          siteId,
          input: cityPagesInput(content, trade, [...unique.values()]) as Prisma.InputJsonValue,
        },
        select: { id: true },
      }));
    } catch (error) {
      // Double clic : une rédaction vient d'être créée (index unique partiel).
      if (isUniqueViolation(error)) {
        const created = await this.prisma.cityPagesGeneration.findFirst({
          where: { siteId, status: { in: ['QUEUED', 'RUNNING'] } },
          select: { id: true },
        });
        if (created) return this.generation(siteId, created.id);
      }
      throw error;
    }
    try {
      await this.queue.add(
        AI_JOBS.generateCityPages,
        { siteId, generationId },
        generateCityPagesOptions(generationId),
      );
    } catch (error) {
      this.logger.error(`Pages par ville du site ${siteId} non planifiées : ${String(error)}`);
      await this.prisma.cityPagesGeneration.updateMany({
        where: { id: generationId, siteId, status: 'QUEUED' },
        data: { status: 'FAILED', error: 'Mise en file impossible.', finishedAt: new Date() },
      });
    }
    return this.generation(siteId, generationId);
  }

  /** État d'une rédaction et, une fois réussie, les pages avec leur adresse. */
  async generation(siteId: string, id: string): Promise<CityPagesGenerationResponse<CityPage>> {
    await this.expireLost(siteId);
    const row = await this.prisma.cityPagesGeneration.findUnique({
      where: { id_siteId: { id, siteId } },
      select: { id: true, status: true, output: true },
    });
    if (!row) throw new NotFoundException();
    const output = row.status === 'SUCCEEDED' ? cityPagesOutputSchema.safeParse(row.output) : null;
    return {
      id: row.id,
      status: row.status,
      pages: output?.success ? withSlugs(output.data) : null,
      remainingToday: await this.remainingToday(siteId),
    };
  }

  private async remainingToday(siteId: string): Promise<number> {
    const now = new Date();
    const today = await this.prisma.cityPagesGeneration.count({
      where: {
        siteId,
        createdAt: {
          gte: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())),
        },
        // Une rédaction qui n'a jamais appelé le modèle (file indisponible) ne compte pas.
        NOT: { status: 'FAILED', attempts: 0 },
      },
    });
    return Math.max(0, CITY_PAGES_DAILY_RUNS - today);
  }

  /** Brouillon, sinon version en ligne : les données envoyées à l'IA en viennent. */
  private async currentContent(siteId: string) {
    const site = await this.prisma.site.findUnique({
      where: { id: siteId },
      select: {
        trade: true,
        publishedContent: { select: { data: true, schemaVersion: true } },
        contents: { where: { status: 'DRAFT' }, select: { data: true, schemaVersion: true } },
      },
    });
    const row = site?.contents[0] ?? site?.publishedContent;
    if (!site || !row) throw new NotFoundException('Publiez d’abord votre site.');
    const parsed = parseSiteContent(row.data, row.schemaVersion);
    if (!parsed.success) {
      this.logger.error(`Contenu du site ${siteId} illisible : ${parsed.error}`);
      throw new ServiceUnavailableException('Le contenu du site est momentanément illisible.');
    }
    return { content: parsed.data, trade: site.trade };
  }

  /** Rédactions bloquées (worker arrêté) : échec, pour pouvoir en relancer une. */
  private async expireLost(siteId: string): Promise<void> {
    const limit = new Date(Date.now() - GENERATION_TIMEOUT_MS);
    await this.prisma.cityPagesGeneration.updateMany({
      where: {
        siteId,
        status: { in: ['QUEUED', 'RUNNING'] },
        OR: [{ startedAt: null, createdAt: { lt: limit } }, { startedAt: { lt: limit } }],
      },
      data: { status: 'FAILED', error: 'Rédaction expirée.', finishedAt: new Date() },
    });
  }
}

function startOfUtcDay(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}
