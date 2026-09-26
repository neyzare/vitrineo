import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/client';

/**
 * Client Prisma unique partagé par api et worker.
 * La connexion est ouverte à la première requête : l'app démarre même si la base
 * n'est pas encore disponible.
 * Étape 01 : exposer un client restreint au siteId du contexte, le client brut
 * restant réservé au worker.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor(config: ConfigService) {
    super({
      adapter: new PrismaPg({ connectionString: config.getOrThrow<string>('DATABASE_URL') }),
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
