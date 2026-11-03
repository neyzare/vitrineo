import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '@weboria/server-prisma';
import type { BillingNotificationJob } from '@weboria/server-queues';
import type Redis from 'ioredis';
import type { WorkerEnv } from '../config/env';
import { MailerService } from '../notifications/mailer.service';
import { WORKER_REDIS } from '../sites/site-cache-purge.service';
import { paymentFailedMail, sitePausedMail } from './billing-emails';

/** Marqueurs « déjà envoyé » (30 jours, par destinataire) : un job rejoué n'envoie pas deux fois. */
const SENT_TTL_SECONDS = 30 * 24 * 60 * 60;

/** E-mails de facturation aux propriétaires du site (paiement refusé, site en pause). */
@Injectable()
export class BillingMailService {
  private readonly appUrl: string;
  private readonly graceDays: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailer: MailerService,
    @Inject(WORKER_REDIS) private readonly redis: Redis,
    config: ConfigService<WorkerEnv, true>,
  ) {
    this.appUrl = config.get('APP_URL', { infer: true });
    this.graceDays = config.get('BILLING_GRACE_DAYS', { infer: true });
  }

  async paymentFailed({ siteId, reference }: BillingNotificationJob): Promise<void> {
    await this.sendOnce(`notif:payment-failed:${reference}`, siteId, async (site, to) => {
      const since = site.subscription?.pastDueSince ?? new Date();
      const until = new Date(since.getTime() + this.graceDays * 86_400_000);
      return paymentFailedMail({ to, appUrl: this.appUrl, siteName: site.name }, until);
    });
  }

  async sitePaused({ siteId, reference }: BillingNotificationJob): Promise<void> {
    await this.sendOnce(`notif:site-paused:${reference}`, siteId, async (site, to) =>
      sitePausedMail(
        { to, appUrl: this.appUrl, siteName: site.name },
        site.suspendedReason === 'UNPAID',
      ),
    );
  }

  private async sendOnce(
    key: string,
    siteId: string,
    build: (
      site: {
        name: string;
        suspendedReason: string | null;
        subscription: { pastDueSince: Date | null } | null;
      },
      to: string,
    ) => Promise<Parameters<MailerService['send']>[0]>,
  ): Promise<void> {
    const site = await this.prisma.site.findUnique({
      where: { id: siteId },
      select: {
        name: true,
        suspendedReason: true,
        subscription: { select: { pastDueSince: true } },
        members: { where: { role: 'OWNER' }, select: { user: { select: { email: true } } } },
      },
    });
    if (!site) return;
    // Un marqueur par destinataire : un job rejoué après un échec n'écrit pas deux fois à ceux
    // déjà servis.
    for (const member of site.members) {
      const sent = `${key}:${member.user.email}`;
      if (await this.redis.exists(sent)) continue;
      await this.mailer.send(await build(site, member.user.email));
      await this.redis.set(sent, '1', 'EX', SENT_TTL_SECONDS);
    }
  }
}
