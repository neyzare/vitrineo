// Chargé en tout premier par main.ts : Sentry doit être initialisé avant NestJS et Express
// pour les instrumenter. Désactivé sans SENTRY_DSN (développement, tests).
import * as Sentry from '@sentry/nestjs';
import { sentryOptions } from '@weboria/server-observability';

const options = sentryOptions(process.env, 'api');
if (options) Sentry.init(options);
