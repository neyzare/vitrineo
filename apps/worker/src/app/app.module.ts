import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { PrismaModule } from '@vitrio/server-prisma';
import { QUEUES } from '@vitrio/server-queues';
import { validateWorkerEnv, type WorkerEnv } from '../config/env';
import { AuthCleanupTask } from '../maintenance/auth-cleanup.task';
import { MailerService } from '../notifications/mailer.service';
import { NotificationsProcessor } from '../notifications/notifications.processor';
import { PasswordResetService } from '../notifications/password-reset.service';

// Les autres processeurs (ai, analytics, reports, google-sync) arrivent avec leurs étapes.
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, cache: true, validate: validateWorkerEnv }),
    PrismaModule,
    ScheduleModule.forRoot(),
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<WorkerEnv, true>) => ({
        connection: { url: config.get('REDIS_URL', { infer: true }) },
      }),
    }),
    BullModule.registerQueue({ name: QUEUES.notifications }),
  ],
  providers: [MailerService, PasswordResetService, NotificationsProcessor, AuthCleanupTask],
})
export class AppModule {}
