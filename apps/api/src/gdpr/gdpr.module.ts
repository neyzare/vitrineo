import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { QUEUES } from '@weboria/server-queues';
import { SiteCacheModule } from '../site-cache/site-cache.module';
import { SitesModule } from '../sites/sites.module';
import { StorageModule } from '../storage/storage.module';
import { PasswordHasher } from '../auth/password-hasher.service';
import { GdprController } from './gdpr.controller';
import { GdprService } from './gdpr.service';

@Module({
  imports: [
    SitesModule,
    SiteCacheModule,
    StorageModule,
    BullModule.registerQueue({ name: QUEUES.privacy }),
  ],
  controllers: [GdprController],
  // Hachage des mots de passe (nouvelle authentification avant suppression), sans état.
  providers: [GdprService, PasswordHasher],
})
export class GdprModule {}
