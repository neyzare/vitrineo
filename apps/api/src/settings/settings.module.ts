import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { QUEUES } from '@weboria/server-queues';
import { SitesModule } from '../sites/sites.module';
import { MembersService } from './members.service';
import {
  AccountController,
  InvitationsController,
  SettingsController,
} from './settings.controller';
import { SettingsService } from './settings.service';

@Module({
  imports: [SitesModule, BullModule.registerQueue({ name: QUEUES.notifications })],
  controllers: [SettingsController, AccountController, InvitationsController],
  providers: [SettingsService, MembersService],
})
export class SettingsModule {}
