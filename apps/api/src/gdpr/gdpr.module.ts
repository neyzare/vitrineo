import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { QUEUES } from '@weboria/server-queues';
import { SiteCacheModule } from '../site-cache/site-cache.module';
import { SitesModule } from '../sites/sites.module';
import { StorageModule } from '../storage/storage.module';
import { AuthModule } from '../auth/auth.module';
import { GdprController } from './gdpr.controller';
import { GdprService } from './gdpr.service';

@Module({
  imports: [
    AuthModule,
    SitesModule,
    SiteCacheModule,
    StorageModule,
    BullModule.registerQueue({ name: QUEUES.privacy }),
  ],
  controllers: [GdprController],
  providers: [GdprService],
})
export class GdprModule {}
