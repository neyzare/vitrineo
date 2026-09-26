import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from '@vitrio/server-prisma';
import { validateApiEnv } from '../config/env';
import { HealthController } from '../health/health.controller';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, cache: true, validate: validateApiEnv }),
    PrismaModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
