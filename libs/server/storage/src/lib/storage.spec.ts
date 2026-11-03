import { z } from 'zod';
import {
  checkStorageEnv,
  DEV_STORAGE_SECRET,
  STORAGE_KEYS,
  storageConfigFrom,
  storageEnvShape,
} from './storage';

const schema = z
  .object({ NODE_ENV: z.string(), ...storageEnvShape })
  .superRefine((env, ctx) => checkStorageEnv(env, ctx));

const complete = {
  NODE_ENV: 'development',
  S3_ENDPOINT: 'http://localhost:9000',
  S3_REGION: 'us-east-1',
  S3_BUCKET: 'weboria-media',
  S3_ACCESS_KEY_ID: 'weboria',
  S3_SECRET_ACCESS_KEY: 'secret',
  S3_PUBLIC_URL: 'http://localhost:9000/weboria-media/',
};

describe('configuration du stockage', () => {
  it('donne la configuration complète, URL publique sans barre finale', () => {
    const config = storageConfigFrom(schema.parse(complete));
    expect(config).toMatchObject({
      bucket: 'weboria-media',
      forcePathStyle: true,
      publicUrl: 'http://localhost:9000/weboria-media',
    });
  });

  it('désactive le stockage quand rien n’est configuré', () => {
    expect(storageConfigFrom(schema.parse({ NODE_ENV: 'development' }))).toBeNull();
  });

  it('exige les variables ensemble', () => {
    expect(schema.safeParse({ NODE_ENV: 'development', S3_BUCKET: 'b' }).success).toBe(false);
    expect(schema.safeParse({ ...complete, S3_PUBLIC_URL: '' }).success).toBe(false);
  });

  it('exige https en production et pour un hôte distant', () => {
    expect(schema.safeParse({ ...complete, NODE_ENV: 'production' }).success).toBe(false);
    expect(
      schema.safeParse({ ...complete, S3_PUBLIC_URL: 'http://s3.example.com/weboria-media' })
        .success,
    ).toBe(false);
    expect(
      schema.safeParse({
        ...complete,
        NODE_ENV: 'production',
        S3_PUBLIC_URL: 'https://s3.example.com/weboria-media',
      }).success,
    ).toBe(true);
  });

  it('refuse le secret de développement en production', () => {
    const production = {
      ...complete,
      NODE_ENV: 'production',
      S3_PUBLIC_URL: 'https://s3.example.com/weboria-media',
    };
    expect(
      schema.safeParse({ ...production, S3_SECRET_ACCESS_KEY: DEV_STORAGE_SECRET }).success,
    ).toBe(false);
    expect(
      schema.safeParse({ ...complete, S3_SECRET_ACCESS_KEY: DEV_STORAGE_SECRET }).success,
    ).toBe(true);
  });

  it('range chaque objet sous le dossier de son site', () => {
    expect(STORAGE_KEYS.upload('s1', 'm1')).toBe('uploads/s1/m1');
    expect(STORAGE_KEYS.image('s1', 'm1')).toBe('sites/s1/m1.webp');
  });
});
