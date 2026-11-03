import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { QUEUES } from '@weboria/server-queues';
import { SitesModule } from '../sites/sites.module';
import { AdviceController } from './advice.controller';
import { AdviceService } from './advice.service';

@Module({
  imports: [SitesModule, BullModule.registerQueue({ name: QUEUES.reports })],
  controllers: [AdviceController],
  providers: [AdviceService],
})
export class AdviceModule {}
