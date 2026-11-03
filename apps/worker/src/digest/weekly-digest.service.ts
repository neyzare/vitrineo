import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '@weboria/server-prisma';
import { NOTIFICATION_SENT_KEYS, type WeeklyDigestJob } from '@weboria/server-queues';
import { addDays, dateColumn } from '@weboria/shared-types';
import type Redis from 'ioredis';
import type { WorkerEnv } from '../config/env';
import { MailerService } from '../notifications/mailer.service';
import { WORKER_REDIS } from '../sites/site-cache-purge.service';
import { type WeekTotals, weeklyDigestMail } from './weekly-digest-email';

const dayFormat = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});

/**
 * Récap hebdomadaire (lundi 8 h, Paris) : demandes, appels et visites des 7 jours écoulés
 * (lundi à dimanche), lus dans les agrégats `DailyStat`, comparés à la semaine d'avant.
 * Seulement pour les sites en ligne qui ont gardé la préférence `weeklyDigest`.
 */
@Injectable()
export class WeeklyDigestService {
  private readonly logger = new Logger(WeeklyDigestService.name);
  private readonly appUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailer: MailerService,
    @Inject(WORKER_REDIS) private readonly redis: Redis,
    config: ConfigService<WorkerEnv, true>,
  ) {
    this.appUrl = config.get('APP_URL', { infer: true });
  }

  async eligibleSiteIds(): Promise<string[]> {
    const sites = await this.prisma.site.findMany({
      where: {
        status: 'ACTIVE',
        OR: [{ notificationSettings: null }, { notificationSettings: { weeklyDigest: true } }],
      },
      select: { id: true },
    });
    return sites.map((site) => site.id);
  }

  async send({ siteId, week: plannedOn }: WeeklyDigestJob): Promise<void> {
    const site = await this.prisma.site.findFirst({
      where: { id: siteId, status: 'ACTIVE' },
      select: {
        name: true,
        notificationSettings: { select: { weeklyDigest: true } },
        members: {
          // Adresses confirmées seulement : aucune donnée de prospect vers une adresse non vérifiée.
          where: { role: 'OWNER', user: { emailVerifiedAt: { not: null } } },
          select: { user: { select: { id: true, email: true, firstName: true } } },
        },
      },
    });
    // Préférence coupée ou site mis en pause entre la planification et l'envoi.
    if (!site || site.notificationSettings?.weeklyDigest === false) return;

    // Jour de planification (lundi), pas celui de l'envoi : un job rejoué couvre la même semaine.
    const today = plannedOn;
    const [week, previous, pendingLeads] = await Promise.all([
      this.totals(siteId, addDays(today, -7), addDays(today, -1)),
      this.totals(siteId, addDays(today, -14), addDays(today, -8)),
      this.prisma.lead.count({ where: { siteId, status: 'NEW' } }),
    ]);
    const periodLabel = `du ${dayFormat.format(dateColumn(addDays(today, -7)))} au ${dayFormat.format(dateColumn(addDays(today, -1)))}`;

    // Un envoi par propriétaire, marqué une fois fait : un job rejoué ne renvoie que l'échec.
    const failures: unknown[] = [];
    for (const { user } of site.members) {
      // Identifiant du compte, jamais l'e-mail : pas de donnée personnelle dans Redis.
      const key = NOTIFICATION_SENT_KEYS.weeklyDigest(`${siteId}:${today}:${user.id}`);
      if (await this.redis.exists(key)) continue;
      try {
        await this.mailer.send(
          weeklyDigestMail({
            to: user.email,
            appUrl: this.appUrl,
            firstName: user.firstName,
            siteName: site.name,
            periodLabel,
            week,
            previous,
            pendingLeads,
          }),
        );
        await this.redis.set(key, '1', 'EX', NOTIFICATION_SENT_KEYS.ttlSeconds);
      } catch (error) {
        failures.push(error);
      }
    }
    if (failures.length) {
      throw new Error(`Récap du site ${siteId} incomplet : ${failures.map(String).join(' ; ')}`);
    }
    this.logger.log(`Récap hebdomadaire envoyé (site ${siteId})`);
  }

  private async totals(siteId: string, from: string, to: string): Promise<WeekTotals> {
    const sum = await this.prisma.dailyStat.aggregate({
      where: { siteId, date: { gte: dateColumn(from), lte: dateColumn(to) } },
      _sum: { leads: true, callClicks: true, visits: true },
    });
    return {
      leads: sum._sum.leads ?? 0,
      callClicks: sum._sum.callClicks ?? 0,
      visits: sum._sum.visits ?? 0,
    };
  }
}
