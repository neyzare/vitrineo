import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { QUEUES } from '@weboria/server-queues';
import { SitesModule } from '../sites/sites.module';
import { CityPagesController } from './city-pages.controller';
import { CityPagesService } from './city-pages.service';

@Module({
  imports: [SitesModule, BullModule.registerQueue({ name: QUEUES.ai })],
  controllers: [CityPagesController],
  providers: [CityPagesService],
})
export class CityPagesModule {}
