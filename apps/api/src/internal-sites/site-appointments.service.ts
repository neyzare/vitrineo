import { InjectQueue } from '@nestjs/bullmq';
import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma, PrismaService } from '@weboria/server-prisma';
import {
  type AppointmentJob,
  appointmentJobId,
  leadJobId,
  type LeadReceivedJob,
  NOTIFICATION_JOBS,
  QUEUES,
} from '@weboria/server-queues';
import {
  type AppointmentSettings,
  appointmentSettingsSchema,
  availableSlots,
  DEFAULT_APPOINTMENT_SETTINGS,
  findSection,
  isAvailable,
  type SiteContent,
} from '@weboria/site-schema';
import {
  type InternalAppointmentByToken,
  type InternalAppointmentRequest,
  type InternalAvailabilityResponse,
  parisDay,
  parisInstant,
  parisTime,
  type SiteRenderResponse,
} from '@weboria/shared-types';
import type { Queue } from 'bullmq';
import { createHash } from 'node:crypto';
import { lockSite } from '../content/site-publisher.service';
import { InternalSitesService } from './internal-sites.service';
import { SiteRateLimiter } from './rate-limiter';
import { SiteAnalyticsService } from './site-analytics.service';
import { TurnstileService } from './turnstile.service';

/**
 * Limites contre les fausses réservations (un concurrent qui remplirait l'agenda) : par réseau
 * et par site sur une heure, par site sur une heure, et rendez-vous à venir par adresse e-mail.
 */
const BOOKING_LIMIT_PER_IP = 3;
const BOOKING_LIMIT_PER_SITE = 12;
const UPCOMING_PER_EMAIL = 3;
/** Consultations des créneaux par réseau et par minute (page jamais mise en cache). */
const AVAILABILITY_LIMIT_PER_IP = 30;
/** Rappel envoyé la veille (24 h avant), s'il reste au moins une heure d'ici là. */
const REMINDER_BEFORE_MS = 24 * 3_600_000;

/**
 * Réservation en ligne depuis la page `/rendez-vous` d'un site (Premium). Le site est résolu
 * depuis le Host (site publié, actif, réservation ouverte), jamais depuis le formulaire.
 * Une réservation crée un prospect (canal rendez-vous) : le professionnel est notifié comme
 * pour une demande de devis et retrouve le client dans son suivi.
 */
@Injectable()
export class SiteAppointmentsService {
  private readonly logger = new Logger(SiteAppointmentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly sites: InternalSitesService,
    private readonly limiter: SiteRateLimiter,
    private readonly turnstile: TurnstileService,
    private readonly analytics: SiteAnalyticsService,
    @InjectQueue(QUEUES.notifications)
    private readonly notifications: Queue<AppointmentJob | LeadReceivedJob>,
  ) {}

  /** Prestations et créneaux libres (page de réservation, jamais mise en cache). */
  async availability(
    host: string,
    clientIp: string,
    now = new Date(),
  ): Promise<InternalAvailabilityResponse> {
    const site = await this.bookableSite(host);
    await this.limiter.hit(
      'availability-ip',
      `${site.siteId}:${this.limiter.ipKey(clientIp)}`,
      AVAILABILITY_LIMIT_PER_IP,
      60,
    );
    const settings = await this.settings(site.siteId);
    const busy = await this.busy(this.prisma, site.siteId, now);
    return {
      services: services(site.content as SiteContent),
      durationMinutes: settings.durationMinutes,
      days: availableSlots(settings, busy, now),
    };
  }

  async book(request: InternalAppointmentRequest, now = new Date()): Promise<void> {
    const site = await this.bookableSite(request.host);
    await this.limiter.hit(
      'booking-ip',
      `${site.siteId}:${this.limiter.ipKey(request.clientIp)}`,
      BOOKING_LIMIT_PER_IP,
      60 * 60,
    );
    await this.turnstile.verify(request.turnstileToken, request.clientIp, request.host);
    await this.limiter.hit(
      'booking-site',
      site.siteId,
      BOOKING_LIMIT_PER_SITE,
      60 * 60,
      'Ce site reçoit beaucoup de réservations en ce moment. Réessayez un peu plus tard, ou appelez directement.',
    );
    const offered = services(site.content as SiteContent);
    if (offered.length && !offered.includes(request.service)) {
      throw new ConflictException('Cette prestation n’est plus proposée. Choisissez-en une autre.');
    }

    const appointment = await this.prisma.$transaction(async (tx) => {
      // Une réservation à la fois par site : deux visiteurs ne prennent pas le même créneau.
      await lockSite(tx, site.siteId);
      const settings = await this.settings(site.siteId, tx);
      const busy = await this.busy(tx, site.siteId, now);
      // Une même adresse ne bloque pas plus de quelques créneaux à l'avance.
      const upcoming = await tx.appointment.count({
        where: {
          siteId: site.siteId,
          status: 'CONFIRMED',
          startsAt: { gt: now },
          lead: { email: { equals: request.email, mode: 'insensitive' } },
        },
      });
      if (upcoming >= UPCOMING_PER_EMAIL) {
        throw new ConflictException(
          'Vous avez déjà plusieurs rendez-vous à venir. Appelez-nous pour en prendre un autre.',
        );
      }
      if (!isAvailable(settings, busy, now, request.day, request.time)) {
        throw new ConflictException(
          'Ce créneau vient d’être réservé ou n’est plus disponible. Choisissez-en un autre.',
        );
      }
      const startsAt = parisInstant(request.day, request.time);
      const endsAt = new Date(startsAt.getTime() + settings.durationMinutes * 60_000);
      const lead = await tx.lead.create({
        data: {
          siteId: site.siteId,
          name: request.name,
          phone: request.phone,
          email: request.email,
          subject:
            `Rendez-vous le ${dayLabel(startsAt)} à ${hourLabel(startsAt)} : ${request.service}`.slice(
              0,
              120,
            ),
          message: request.message || null,
          channel: 'APPOINTMENT',
          landingPath: '/rendez-vous',
          pagesViewed: [],
          receivedAt: now,
          statusChangedAt: now,
          lastActivityAt: now,
        },
        select: { id: true },
      });
      await tx.leadEvent.create({
        data: { siteId: site.siteId, leadId: lead.id, type: 'LEAD_RECEIVED', occurredAt: now },
      });
      return tx.appointment.create({
        data: { siteId: site.siteId, leadId: lead.id, service: request.service, startsAt, endsAt },
        select: { id: true, leadId: true, startsAt: true },
      });
    });

    await this.analytics.formSubmitted(
      site.siteId,
      { host: request.host, landingPath: '/rendez-vous', userAgent: request.userAgent },
      now,
    );
    // Réservation enregistrée : un échec de mise en file ne la fait pas échouer (elle reste
    // visible dans le dashboard).
    try {
      const job = { siteId: site.siteId, appointmentId: appointment.id };
      await this.notifications.add(
        NOTIFICATION_JOBS.leadReceived,
        { siteId: site.siteId, leadId: appointment.leadId },
        { jobId: leadJobId.received(appointment.leadId) },
      );
      await this.notifications.add(NOTIFICATION_JOBS.appointmentBooked, job, {
        jobId: appointmentJobId.booked(appointment.id),
      });
      const delay = appointment.startsAt.getTime() - REMINDER_BEFORE_MS - now.getTime();
      if (delay > 3_600_000) {
        await this.notifications.add(NOTIFICATION_JOBS.appointmentReminder, job, {
          jobId: appointmentJobId.reminder(appointment.id),
          delay,
        });
      }
    } catch (error) {
      this.logger.error(
        `Notifications du rendez-vous ${appointment.id} non planifiées : ${String(error)}`,
      );
    }
  }

  /** Rendez-vous du lien d'annulation (page d'annulation du site). */
  async byToken(host: string, token: string): Promise<InternalAppointmentByToken> {
    const appointment = await this.findByToken(host, token);
    return {
      service: appointment.service,
      day: parisDay(appointment.startsAt),
      time: parisTime(appointment.startsAt),
      status: appointment.status,
    };
  }

  /** Annulation par le client (lien de l'e-mail) ; sans effet si déjà annulé ou passé. */
  async cancelByToken(host: string, token: string, now = new Date()): Promise<void> {
    const appointment = await this.findByToken(host, token);
    if (appointment.status !== 'CONFIRMED' || appointment.startsAt <= now) return;
    const { count } = await this.prisma.appointment.updateMany({
      where: { id: appointment.id, siteId: appointment.siteId, status: 'CONFIRMED' },
      data: { status: 'CANCELLED', cancelledBy: 'CUSTOMER', cancelledAt: now },
    });
    if (!count) return;
    try {
      await this.notifications.add(
        NOTIFICATION_JOBS.appointmentCancelled,
        { siteId: appointment.siteId, appointmentId: appointment.id },
        { jobId: appointmentJobId.cancelled(appointment.id) },
      );
    } catch (error) {
      this.logger.error(
        `Annulation du rendez-vous ${appointment.id} non notifiée : ${String(error)}`,
      );
    }
  }

  private async findByToken(host: string, token: string) {
    // Le site vient du Host : un jeton valide ne sert que sur le site qui l'a émis.
    const site = await this.sites.byHost(host);
    const appointment = await this.prisma.appointment.findFirst({
      where: {
        siteId: site.siteId,
        cancelTokenHash: createHash('sha256').update(token).digest('hex'),
      },
      select: { id: true, siteId: true, service: true, startsAt: true, status: true },
    });
    if (!appointment) throw new NotFoundException();
    return appointment;
  }

  /** Site publié dont la réservation est ouverte (droit Premium et réglage activé). */
  private async bookableSite(host: string): Promise<SiteRenderResponse> {
    const site = await this.sites.byHost(host);
    if (site.appointments !== true) throw new NotFoundException();
    return site;
  }

  private async settings(
    siteId: string,
    db: Prisma.TransactionClient | PrismaService = this.prisma,
  ): Promise<AppointmentSettings> {
    const row = await db.appointmentSettings.findUnique({ where: { siteId } });
    if (!row) return DEFAULT_APPOINTMENT_SETTINGS;
    const parsed = appointmentSettingsSchema.safeParse({ ...row, hours: row.hours });
    return parsed.success ? parsed.data : { ...DEFAULT_APPOINTMENT_SETTINGS, enabled: false };
  }

  /** Rendez-vous confirmés à venir (les créneaux qu'ils occupent ne sont plus libres). */
  private busy(db: Prisma.TransactionClient | PrismaService, siteId: string, now: Date) {
    return db.appointment.findMany({
      where: { siteId, status: 'CONFIRMED', endsAt: { gt: now } },
      select: { startsAt: true, endsAt: true },
    });
  }
}

/** Prestations proposées : les services du site (sinon, une réservation sans prestation). */
function services(content: SiteContent): string[] {
  return findSection(content, 'services')?.items.map((item) => item.title) ?? [];
}

/** « 8h », « 9h30 » (heure de Paris). */
function hourLabel(instant: Date): string {
  const [hours, minutes] = parisTime(instant).split(':');
  return `${Number(hours)}h${minutes === '00' ? '' : minutes}`;
}

/** « mardi 14 octobre ». */
export function dayLabel(instant: Date): string {
  return instant.toLocaleDateString('fr-FR', {
    timeZone: 'Europe/Paris',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}
