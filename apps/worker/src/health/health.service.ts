import {
  Inject,
  Injectable,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as Sentry from '@sentry/nestjs';
import { QUEUES } from '@weboria/server-queues';
import type Redis from 'ioredis';
import type { Server } from 'node:http';
import { AiProcessor } from '../ai/ai.processor';
import { AnalyticsProcessor } from '../analytics/analytics.processor';
import { BillingProcessor } from '../billing/billing.processor';
import type { WorkerEnv } from '../config/env';
import { DomainsProcessor } from '../domains/domains.processor';
import { GoogleSyncProcessor } from '../google/google-sync.processor';
import { MediaProcessor } from '../media/media.processor';
import { NotificationsProcessor } from '../notifications/notifications.processor';
import { PrivacyProcessor } from '../privacy/privacy.processor';
import { ReportsProcessor } from '../reports/reports.processor';
import { SitesProcessor } from '../sites/sites.processor';
import { WORKER_REDIS } from '../sites/site-cache-purge.service';
import { checkWorkerHealth, reportFinalFailure, startHealthServer } from './worker-health';

/**
 * Supervision du worker : sonde de santé interne (port `WORKER_HEALTH_PORT`) et signalement à
 * Sentry des jobs en échec définitif.
 */
@Injectable()
export class HealthService implements OnApplicationBootstrap, OnApplicationShutdown {
  private server: Server | null = null;

  constructor(
    @Inject(WORKER_REDIS) private readonly redis: Redis,
    private readonly config: ConfigService<WorkerEnv, true>,
    private readonly notifications: NotificationsProcessor,
    private readonly sites: SitesProcessor,
    private readonly analytics: AnalyticsProcessor,
    private readonly googleSync: GoogleSyncProcessor,
    private readonly media: MediaProcessor,
    private readonly ai: AiProcessor,
    private readonly billing: BillingProcessor,
    private readonly domains: DomainsProcessor,
    private readonly reports: ReportsProcessor,
    private readonly privacy: PrivacyProcessor,
  ) {}

  onApplicationBootstrap(): void {
    const hosts = [
      { queue: QUEUES.notifications, host: this.notifications },
      { queue: QUEUES.sites, host: this.sites },
      { queue: QUEUES.analytics, host: this.analytics },
      { queue: QUEUES.googleSync, host: this.googleSync },
      { queue: QUEUES.media, host: this.media },
      { queue: QUEUES.ai, host: this.ai },
      { queue: QUEUES.billing, host: this.billing },
      { queue: QUEUES.domains, host: this.domains },
      { queue: QUEUES.reports, host: this.reports },
      { queue: QUEUES.privacy, host: this.privacy },
    ];
    const capture = (error: unknown, context: Parameters<typeof Sentry.captureException>[1]) =>
      Sentry.captureException(error, context);
    for (const { queue, host } of hosts) {
      try {
        host.worker.on('failed', reportFinalFailure(capture, queue));
      } catch {
        // Worker absent (file désactivée) : rien à surveiller.
      }
    }
    this.server = startHealthServer(this.config.get('WORKER_HEALTH_PORT', { infer: true }), () =>
      checkWorkerHealth(() => this.redis.ping(), hosts),
    );
  }

  onApplicationShutdown(): void {
    this.server?.close();
  }
}
