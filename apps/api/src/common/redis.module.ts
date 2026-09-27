import {
  Global,
  Inject,
  Module,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import type { ApiEnv } from '../config/env';

/** Connexion Redis partagée (rate limiting, compteurs d'échecs de connexion). */
export const REDIS = Symbol('REDIS');

@Global()
@Module({
  providers: [
    {
      provide: REDIS,
      inject: [ConfigService],
      useFactory: (config: ConfigService<ApiEnv, true>) =>
        new Redis(config.get('REDIS_URL', { infer: true }), {
          // Échoue vite si Redis est indisponible, au lieu de mettre les requêtes en attente.
          maxRetriesPerRequest: 1,
          enableOfflineQueue: false,
        }),
    },
  ],
  exports: [REDIS],
})
export class RedisModule implements OnModuleInit, OnApplicationShutdown {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  /** Attend Redis avant d'accepter des requêtes (sinon les premières échoueraient). */
  async onModuleInit(): Promise<void> {
    if (this.redis.status === 'ready') return;
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Redis injoignable après 10 s.')), 10_000);
      this.redis.once('ready', () => {
        clearTimeout(timeout);
        resolve();
      });
    });
  }

  async onApplicationShutdown(): Promise<void> {
    await this.redis.quit();
  }
}
