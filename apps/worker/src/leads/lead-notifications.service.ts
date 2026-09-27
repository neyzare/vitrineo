import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '@vitrio/server-prisma';
import {
  type LeadFollowUpJob,
  leadJobId,
  type LeadReceivedJob,
  NOTIFICATION_JOBS,
  NOTIFICATION_SENT_KEYS,
  QUEUES,
} from '@vitrio/server-queues';
import type { Queue } from 'bullmq';
import type Redis from 'ioredis';
import type { WorkerEnv } from '../config/env';
import { MailerService } from '../notifications/mailer.service';
import { WORKER_REDIS } from '../sites/site-cache-purge.service';
import { followUpMail, type LeadMailContext, newLeadMail, urgentLeadSms } from './lead-emails';
import { SmsSender } from './sms-sender';

/** Réglages appliqués quand le site n'a encore rien choisi (valeurs par défaut du schéma). */
const DEFAULT_SETTINGS = {
  emailOnLead: true,
  smsOnUrgentLead: false,
  smsPhone: null as string | null,
  followUpReminder: true,
  followUpDelayMinutes: 120,
};

/**
 * Notifications d'une nouvelle demande, selon les réglages du site (maquette AppParametres) :
 * e-mail aux propriétaires, SMS si la demande est urgente, puis relance si elle reste sans
 * réponse. Jobs rejouables : chaque envoi est marqué dans Redis une fois fait, et n'est pas
 * refait par une nouvelle tentative.
 */
@Injectable()
export class LeadNotificationsService {
  private readonly logger = new Logger(LeadNotificationsService.name);
  private readonly appUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailer: MailerService,
    private readonly sms: SmsSender,
    @Inject(WORKER_REDIS) private readonly redis: Redis,
    @InjectQueue(QUEUES.notifications) private readonly queue: Queue<LeadFollowUpJob>,
    config: ConfigService<WorkerEnv, true>,
  ) {
    this.appUrl = config.get('APP_URL', { infer: true });
  }

  async leadReceived({ siteId, leadId }: LeadReceivedJob): Promise<void> {
    const loaded = await this.load(siteId, leadId);
    if (!loaded) return;
    const { settings, owners, context, smsPhone } = loaded;

    if (settings.emailOnLead) {
      await this.once(NOTIFICATION_SENT_KEYS.leadEmail(leadId), async () => {
        for (const owner of owners) {
          await this.mailer.send(newLeadMail({ ...context, to: owner.email }));
        }
      });
    }

    if (context.lead.isUrgent && settings.smsOnUrgentLead && smsPhone) {
      await this.once(NOTIFICATION_SENT_KEYS.leadSms(leadId), () =>
        this.sms.send(smsPhone, urgentLeadSms(context)),
      );
    }

    if (settings.followUpReminder) {
      await this.queue.add(
        NOTIFICATION_JOBS.leadFollowUp,
        { siteId, leadId },
        { jobId: leadJobId.followUp(leadId), delay: settings.followUpDelayMinutes * 60_000 },
      );
    }
    this.logger.log(`Demande ${leadId} notifiée (site ${siteId})`);
  }

  /** Relance : seulement si la demande est toujours « Nouveau » et sans premier contact. */
  async followUp({ siteId, leadId }: LeadFollowUpJob): Promise<void> {
    const loaded = await this.load(siteId, leadId);
    if (!loaded) return;
    const { settings, owners, context, status, contacted } = loaded;
    if (!settings.followUpReminder || status !== 'NEW' || contacted) return;

    await this.once(NOTIFICATION_SENT_KEYS.leadFollowUp(leadId), async () => {
      for (const owner of owners) {
        await this.mailer.send(
          followUpMail({ ...context, to: owner.email }, settings.followUpDelayMinutes),
        );
      }
    });
    this.logger.log(`Relance envoyée pour la demande ${leadId}`);
  }

  /** Exécute `send` une seule fois pour cette clé (marqueur posé après un envoi réussi). */
  private async once(key: string, send: () => Promise<void>): Promise<void> {
    if (await this.redis.exists(key)) return;
    await send();
    await this.redis.set(key, '1', 'EX', NOTIFICATION_SENT_KEYS.ttlSeconds);
  }

  /** Demande, site, propriétaires et réglages ; `null` si la demande n'existe plus. */
  private async load(siteId: string, leadId: string) {
    const lead = await this.prisma.lead.findUnique({
      where: { id_siteId: { id: leadId, siteId } },
      select: {
        id: true,
        name: true,
        phone: true,
        email: true,
        city: true,
        subject: true,
        message: true,
        isUrgent: true,
        trafficSource: true,
        searchQuery: true,
        receivedAt: true,
        status: true,
        firstContactAt: true,
        site: {
          select: {
            status: true,
            notificationSettings: true,
            domains: { select: { hostname: true, isPrimary: true, type: true } },
            members: {
              where: { role: 'OWNER' },
              select: { user: { select: { email: true, phone: true } } },
            },
          },
        },
      },
    });
    // Demande supprimée (RGPD) ou site fermé entre-temps : plus rien à envoyer.
    if (!lead) return null;
    const { site, status, firstContactAt, ...leadFields } = lead;
    if (site.status === 'CLOSED') return null;

    const settings = { ...DEFAULT_SETTINGS, ...(site.notificationSettings ?? {}) };
    const owners = site.members.map((member) => member.user);
    const domain =
      site.domains.find((item) => item.isPrimary) ??
      site.domains.find((item) => item.type === 'SUBDOMAIN') ??
      site.domains[0];

    const context: Omit<LeadMailContext, 'to'> = {
      appUrl: this.appUrl,
      siteDomain: domain?.hostname ?? 'votre site',
      lead: leadFields,
    };
    return {
      settings,
      owners,
      status,
      contacted: firstContactAt !== null,
      smsPhone: settings.smsPhone || owners.find((owner) => owner.phone)?.phone || null,
      context: context as LeadMailContext,
    };
  }
}
