import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { QUEUES } from '@weboria/server-queues';
import { SiteCacheService } from './site-cache.service';

/**
 * Cache du rendu des sites, partagé par tous les modules qui modifient ce qu'un site affiche
 * (contenu, paramètres, abonnement, domaines).
 */
@Module({
  imports: [BullModule.registerQueue({ name: QUEUES.sites })],
  providers: [SiteCacheService],
  exports: [SiteCacheService],
})
export class SiteCacheModule {}
