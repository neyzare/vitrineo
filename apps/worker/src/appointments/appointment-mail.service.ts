import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '@weboria/server-prisma';
import type { AppointmentJob } from '@weboria/server-queues';
import { parseSiteContent, tradeDefinition } from '@weboria/site-schema';
import { canonicalHostname, siteColor } from '@weboria/shared-types';
import type Redis from 'ioredis';
import { createHash, randomBytes } from 'node:crypto';
import type { WorkerEnv } from '../config/env';
import { MailerService } from '../notifications/mailer.service';
import { WORKER_REDIS } from '../sites/site-cache-purge.service';
import {
  type AppointmentMailContext,
  bookedMail,
  cancelledForCustomerMail,
  cancelledForOwnerMail,
  reminderMail,
  whenLabels,
} from './appointment-emails';

/** Marqueurs « déjà envoyé » (30 jours) : un job rejoué n'envoie pas deux fois. */
const SENT_TTL_SECONDS = 30 * 24 * 60 * 60;

/**
 * E-mails des rendez-vous en ligne (Premium) : confirmation et rappel au client (avec le lien
 * d'annulation), annulation à l'autre partie. La nouvelle réservation est notifiée au
 * professionnel par le circuit des demandes (`lead-received`).
 */
@Injectable()
export class AppointmentMailService {
  private readonly appUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailer: MailerService,
    @Inject(WORKER_REDIS) private readonly redis: Redis,
    config: ConfigService<WorkerEnv, true>,
  ) {
    this.appUrl = config.get('APP_URL', { infer: true });
  }

  /**
   * Confirmation au client. Le jeton d'annulation est tiré ici et n'existe que dans l'e-mail
   * (SHA-256 sur le rendez-vous) ; un job rejoué après l'envoi n'en tire pas un nouveau.
   */
  async booked(job: AppointmentJob): Promise<void> {
    const key = `notif:appointment-booked:${job.appointmentId}`;
    if (await this.redis.exists(key)) return;
    const data = await this.load(job);
    if (!data || data.status !== 'CONFIRMED' || !data.customerEmail || !data.host) return;
    const token = randomBytes(32).toString('base64url');
    await this.prisma.appointment.updateMany({
      where: { id: job.appointmentId, siteId: job.siteId },
      data: { cancelTokenHash: createHash('sha256').update(token).digest('hex') },
    });
    await this.mailer.send(
      bookedMail(data.context, data.customerEmail, cancelUrl(data.host, token)),
    );
    await this.redis.set(key, '1', 'EX', SENT_TTL_SECONDS);
  }

  /**
   * Rappel la veille : un nouveau jeton remplace le précédent (le lien de la confirmation
   * cesse de fonctionner, celui du rappel le remplace). Rien si le rendez-vous est annulé.
   */
  async reminder(job: AppointmentJob): Promise<void> {
    const key = `notif:appointment-reminder:${job.appointmentId}`;
    if (await this.redis.exists(key)) return;
    const data = await this.load(job);
    if (!data || data.status !== 'CONFIRMED' || !data.customerEmail || !data.host) return;
    if (data.startsAt.getTime() <= Date.now()) return;
    const token = randomBytes(32).toString('base64url');
    await this.prisma.appointment.updateMany({
      where: { id: job.appointmentId, siteId: job.siteId, status: 'CONFIRMED' },
      data: { cancelTokenHash: createHash('sha256').update(token).digest('hex') },
    });
    await this.mailer.send(
      reminderMail(data.context, data.customerEmail, cancelUrl(data.host, token)),
    );
    await this.redis.set(key, '1', 'EX', SENT_TTL_SECONDS);
  }

  /** Annulation : au client si le professionnel a annulé, aux propriétaires sinon. */
  async cancelled(job: AppointmentJob): Promise<void> {
    const data = await this.load(job);
    if (!data || data.status !== 'CANCELLED') return;
    if (data.cancelledBy === 'OWNER') {
      const key = `notif:appointment-cancelled:${job.appointmentId}`;
      if (!data.customerEmail || !data.host || (await this.redis.exists(key))) return;
      await this.mailer.send(
        cancelledForCustomerMail(
          data.context,
          data.customerEmail,
          `https://${data.host}/rendez-vous`,
        ),
      );
      await this.redis.set(key, '1', 'EX', SENT_TTL_SECONDS);
      return;
    }
    for (const to of data.owners) {
      const key = `notif:appointment-cancelled:${job.appointmentId}:${to}`;
      if (await this.redis.exists(key)) continue;
      await this.mailer.send(cancelledForOwnerMail(data.context, to, this.appUrl));
      await this.redis.set(key, '1', 'EX', SENT_TTL_SECONDS);
    }
  }

  private async load({ siteId, appointmentId }: AppointmentJob) {
    const appointment = await this.prisma.appointment.findUnique({
      where: { id_siteId: { id: appointmentId, siteId } },
      select: {
        service: true,
        startsAt: true,
        endsAt: true,
        status: true,
        cancelledBy: true,
        lead: { select: { name: true, email: true } },
        site: {
          select: {
            name: true,
            trade: true,
            primaryColor: true,
            domains: { select: { hostname: true, type: true, status: true, isPrimary: true } },
            publishedContent: { select: { data: true, schemaVersion: true } },
            // Adresses confirmées seulement (le nom du client y figure).
            members: {
              where: { role: 'OWNER', user: { emailVerifiedAt: { not: null } } },
              select: { user: { select: { email: true } } },
            },
          },
        },
      },
    });
    if (!appointment) return null;
    const { site } = appointment;
    const content = site.publishedContent
      ? parseSiteContent(site.publishedContent.data, site.publishedContent.schemaVersion)
      : null;
    const business = content?.success ? content.data.business : null;
    const { day, time } = whenLabels(appointment.startsAt);
    // Un métier qui se déplace n'a pas d'adresse de rendez-vous à indiquer.
    const address =
      business && !tradeDefinition(site.trade).mobile
        ? `${business.address.street}, ${business.address.postalCode} ${business.address.city}`
        : null;
    const context: AppointmentMailContext = {
      business: {
        name: business?.name ?? site.name,
        phone: business?.phone ?? '',
        ...(business?.email ? { email: business.email } : {}),
        address,
        color: siteColor(site.primaryColor),
      },
      customer: { name: appointment.lead.name, email: appointment.lead.email },
      service: appointment.service,
      day,
      time,
      durationMinutes: Math.round(
        (appointment.endsAt.getTime() - appointment.startsAt.getTime()) / 60_000,
      ),
    };
    return {
      context,
      status: appointment.status,
      cancelledBy: appointment.cancelledBy,
      startsAt: appointment.startsAt,
      customerEmail: appointment.lead.email,
      host: canonicalHostname(site.domains),
      owners: site.members.map((member) => member.user.email),
    };
  }
}

function cancelUrl(host: string, token: string): string {
  return `https://${host}/rendez-vous/annuler/${token}`;
}
