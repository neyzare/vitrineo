import './instrument';
import { Logger as NestLogger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app/app.module';

async function bootstrap(): Promise<void> {
  // Contexte applicatif sans serveur HTTP public : le worker consomme des files et lance des
  // tâches planifiées ; la connexion BullMQ garde le processus en vie jusqu'à SIGTERM/SIGINT,
  // qui ferme proprement les Workers (jobs en cours terminés, dans stop_grace_period).
  const app = await NestFactory.createApplicationContext(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  app.enableShutdownHooks();
  NestLogger.log('Worker démarré', 'Bootstrap');
}

void bootstrap();
