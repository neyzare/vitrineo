import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { QUEUES } from '@weboria/server-queues';
import { GoogleCallbackController, SearchConsoleController } from './integrations.controller';
import { SearchConsoleService } from './search-console.service';

@Module({
  imports: [BullModule.registerQueue({ name: QUEUES.googleSync })],
  controllers: [SearchConsoleController, GoogleCallbackController],
  providers: [SearchConsoleService],
  exports: [SearchConsoleService],
})
export class IntegrationsModule {}
