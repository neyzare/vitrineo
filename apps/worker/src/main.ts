import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app/app.module';

async function bootstrap(): Promise<void> {
  // Contexte applicatif sans serveur HTTP : le worker ne fait que consommer des files.
  const app = await NestFactory.createApplicationContext(AppModule);
  app.enableShutdownHooks();
  // Tant qu'aucun processeur BullMQ ne tient de connexion ouverte, rien ne garde le
  // processus en vie : ce minuteur le fait jusqu'à SIGTERM/SIGINT. À retirer à l'étape 07.
  setInterval(() => undefined, 60_000);
  Logger.log('Worker démarré', 'Bootstrap');
}

void bootstrap();
