import './instrument';
import { Logger as NestLogger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app/app.module';
import { configureApp } from './app/configure-app';
import type { ApiEnv } from './config/env';

async function bootstrap(): Promise<void> {
  // rawBody : nécessaire pour vérifier la signature des webhooks Stripe.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
    bufferLogs: true,
  });
  // Journaux JSON (pino), sans cookies ni IP : voir libs/server/observability.
  app.useLogger(app.get(Logger));
  configureApp(app);
  app.enableShutdownHooks();

  const config = app.get<ConfigService<ApiEnv, true>>(ConfigService);
  const port = config.get('PORT', { infer: true });
  await app.listen(port);
  NestLogger.log(`API démarrée sur le port ${port}`, 'Bootstrap');
}

void bootstrap();
