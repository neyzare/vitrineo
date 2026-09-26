import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from '@vitrio/server-prisma';
import { validateWorkerEnv } from '../config/env';

// Les processeurs BullMQ (notifications, ai, analytics, reports, google-sync) arrivent
// avec leurs étapes respectives.
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, cache: true, validate: validateWorkerEnv }),
    PrismaModule,
  ],
})
export class AppModule {}
