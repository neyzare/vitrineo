// Chargé en tout premier par main.ts : Sentry avant NestJS. Désactivé sans SENTRY_DSN.
import * as Sentry from '@sentry/nestjs';
import { sentryOptions } from '@weboria/server-observability';

const options = sentryOptions(process.env, 'worker');
if (options) Sentry.init(options);
