import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { noStore, originCheck } from '../common/http/security.middleware';
import type { ApiEnv } from '../config/env';

/**
 * Routes appelées par des tiers ou des services avec leur propre vérification : API interne
 * (jeton, serveur de rendu des sites), webhook Stripe (signature vérifiée).
 */
const ORIGIN_CHECK_EXEMPT: readonly string[] = ['/internal', '/webhooks/stripe'];

/**
 * Réglages HTTP communs à `main.ts` et aux tests e2e : préfixe, sécurité, cookies, CORS,
 * validation. Une seule source, pour que les tests couvrent la vraie configuration.
 */
export function configureApp(app: INestApplication): void {
  const config = app.get<ConfigService<ApiEnv, true>>(ConfigService);
  const appUrl = config.get('APP_URL', { infer: true });

  app.setGlobalPrefix('api');
  // IP réelle du client derrière Caddy ou le CDN (rate limiting) ; 0 en local.
  (app as NestExpressApplication).set(
    'trust proxy',
    config.get('TRUST_PROXY_HOPS', { infer: true }),
  );

  app.use(helmet());
  app.use(cookieParser());
  app.use(noStore);
  app.use(
    originCheck(
      appUrl,
      ORIGIN_CHECK_EXEMPT.map((path) => `/api${path}`),
    ),
  );
  app.enableCors({ origin: new URL(appUrl).origin, credentials: true });

  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
}
