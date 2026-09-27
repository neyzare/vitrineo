import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app/app.module';

async function bootstrap(): Promise<void> {
  // Contexte applicatif sans serveur HTTP : le worker consomme des files et lance des tâches
  // planifiées ; la connexion BullMQ garde le processus en vie jusqu'à SIGTERM/SIGINT.
  const app = await NestFactory.createApplicationContext(AppModule);
  app.enableShutdownHooks();
  Logger.log('Worker démarré', 'Bootstrap');
}

void bootstrap();
