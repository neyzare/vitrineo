import { InjectQueue } from '@nestjs/bullmq';
import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma, PrismaService } from '@weboria/server-prisma';
import {
  type AppointmentJob,
  appointmentJobId,
  NOTIFICATION_JOBS,
  QUEUES,
} from '@weboria/server-queues';
import {
  type AppointmentSettings,
  appointmentSettingsSchema,
  DEFAULT_APPOINTMENT_SETTINGS,
} from '@weboria/site-schema';
import { type AppointmentsResponse, startOfParisDay, parisDay } from '@weboria/shared-types';
import type { Queue } from 'bullmq';
import { z } from 'zod';
import { SitePublisher } from '../content/site-publisher.service';

/** Rendez-vous affichés au plus (les prochains). */
const UPCOMING_LIMIT = 200;

/**
 * Prise de rendez-vous du dashboard (Premium) : réglages, rendez-vous à venir, annulation par
 * le professionnel. `siteId` vient toujours du SiteAccessGuard.
 */
@Injectable()
export class AppointmentsService {
  private readonly logger = new Logger(AppointmentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly publisher: SitePublisher,
    @InjectQueue(QUEUES.notifications) private readonly notifications: Queue<AppointmentJob>,
  ) {}

  async overview(
    siteId: string,
    now = new Date(),
  ): Promise<AppointmentsResponse<AppointmentSettings>> {
    const [row, appointments] = await Promise.all([
      this.prisma.appointmentSettings.findUnique({ where: { siteId } }),
      this.prisma.appointment.findMany({
        where: { siteId, startsAt: { gte: startOfParisDay(parisDay(now)) } },
        orderBy: { startsAt: 'asc' },
        take: UPCOMING_LIMIT,
        select: {
          id: true,
          leadId: true,
          service: true,
          startsAt: true,
          endsAt: true,
          status: true,
          cancelledBy: true,
          lead: { select: { name: true, phone: true, email: true } },
        },
      }),
    ]);
    const parsed = row ? appointmentSettingsSchema.safeParse(row) : null;
    return {
      settings: parsed?.success ? parsed.data : DEFAULT_APPOINTMENT_SETTINGS,
      upcoming: appointments.map(({ lead, startsAt, endsAt, ...item }) => ({
        ...item,
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        customer: lead,
      })),
    };
  }

  async saveSettings(siteId: string, body: unknown): Promise<AppointmentSettings> {
    const parsed = appointmentSettingsSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(z.prettifyError(parsed.error));
    const settings = parsed.data;
    if (settings.enabled && !settings.hours.length) {
      throw new BadRequestException(
        'Ajoutez au moins une plage horaire pour ouvrir la réservation.',
      );
    }
    const data = { ...settings, hours: settings.hours as Prisma.InputJsonValue };
    const before = await this.prisma.appointmentSettings.findUnique({
      where: { siteId },
      select: { enabled: true },
    });
    await this.prisma.appointmentSettings.upsert({
      where: { siteId },
      create: { siteId, ...data },
      update: data,
    });
    // Ouverture ou fermeture : le site change (bouton et page de réservation).
    if ((before?.enabled ?? false) !== settings.enabled) {
      await this.publisher.invalidateCache(siteId);
    }
    return settings;
  }

  /** Annulation par le professionnel : le client est prévenu par e-mail. */
  async cancel(siteId: string, id: string, now = new Date()): Promise<void> {
    const { count } = await this.prisma.appointment.updateMany({
      where: { id, siteId, status: 'CONFIRMED' },
      data: { status: 'CANCELLED', cancelledBy: 'OWNER', cancelledAt: now },
    });
    if (!count) {
      const exists = await this.prisma.appointment.count({ where: { id, siteId } });
      if (!exists) throw new NotFoundException();
      return;
    }
    try {
      await this.notifications.add(
        NOTIFICATION_JOBS.appointmentCancelled,
        { siteId, appointmentId: id },
        { jobId: appointmentJobId.cancelled(id) },
      );
    } catch (error) {
      this.logger.error(`Annulation du rendez-vous ${id} non notifiée : ${String(error)}`);
    }
  }
}
