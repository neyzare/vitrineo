import type { S3Client } from '@aws-sdk/client-s3';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createS3Client, type StorageConfig, storageConfigFrom } from '@weboria/server-storage';
import type { ApiEnv } from '../config/env';

/** Stockage des photos, ou `null` s'il n'est pas configuré (envoi de photos désactivé). */
export const STORAGE = Symbol('STORAGE');

export interface Storage {
  config: StorageConfig;
  s3: S3Client;
}

@Module({
  providers: [
    {
      provide: STORAGE,
      inject: [ConfigService],
      useFactory: (config: ConfigService<ApiEnv, true>): Storage | null => {
        const storage = storageConfigFrom({
          S3_ENDPOINT: config.get('S3_ENDPOINT', { infer: true }),
          S3_REGION: config.get('S3_REGION', { infer: true }),
          S3_BUCKET: config.get('S3_BUCKET', { infer: true }),
          S3_ACCESS_KEY_ID: config.get('S3_ACCESS_KEY_ID', { infer: true }),
          S3_SECRET_ACCESS_KEY: config.get('S3_SECRET_ACCESS_KEY', { infer: true }),
          S3_FORCE_PATH_STYLE: config.get('S3_FORCE_PATH_STYLE', { infer: true }),
          S3_PUBLIC_URL: config.get('S3_PUBLIC_URL', { infer: true }),
        });
        return storage ? { config: storage, s3: createS3Client(storage) } : null;
      },
    },
  ],
  exports: [STORAGE],
})
export class StorageModule {}
