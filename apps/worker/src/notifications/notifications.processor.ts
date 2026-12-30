import { BillingMailService } from '../billing/billing-mail.service';
import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, type OnApplicationBootstrap } from '@nestjs/common';
import {
  type AppointmentJob,
  type EmailVerificationJob,
  type BillingNotificationJob,
  type LeadReceivedJob,
  type MonthlyReportMailJob,
  NOTIFICATION_JOBS,
  type NotificationJob,
  type PasswordResetJob,
  QUEUES,
  type SiteInvitationJob,
  weeklyDigestJobId,
  type WeeklyDigestJob,
} from '@weboria/server-queues';
import { parisDay } from '@weboria/shared-types';
import type { Job, Queue } from 'bullmq';
import { AppointmentMailService } from '../appointments/appointment-mail.service';
import { WeeklyDigestService } from '../digest/weekly-digest.service';
import { LeadNotificationsService } from '../leads/lead-notifications.service';
import { SiteInvitationService } from '../privacy/site-invitation.service';
import { ReportMailService } from '../reports/report-mail.service';
import { EmailVerificationService } from './email-verification.service';
import { PasswordResetService } from './password-reset.service';

/**
 * File `notifications` : e-mails et SMS transactionnels (push à une étape suivante), et le
 * récap hebdomadaire du lundi à 8 h (Paris).
 */
@Processor(QUEUES.notifications)
export class NotificationsProcessor extends WorkerHost implements OnApplicationBootstrap {
  private readonly logger = new Logger(NotificationsProcessor.name);

  constructor(
    private readonly passwordReset: PasswordResetService,
    private readonly leads: LeadNotificationsService,
    private readonly billing: BillingMailService,
    private readonly reports: ReportMailService,
    private readonly invitations: SiteInvitationService,
    private readonly digest: WeeklyDigestService,
    private readonly appointments: AppointmentMailService,
    private readonly emailVerification: EmailVerificationService,
    @InjectQueue(QUEUES.notifications) private readonly queue: Queue<NotificationJob | undefined>,
  ) {
    super();
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.upsertJobScheduler(
      NOTIFICATION_JOBS.recoverLeadNotifications,
      { every: 5 * 60_000 },
      {
        name: NOTIFICATION_JOBS.recoverLeadNotifications,
        opts: { attempts: 1, removeOnComplete: true, removeOnFail: { age: 86_400 } },
      },
    );
    await this.queue.upsertJobScheduler(
      NOTIFICATION_JOBS.scheduleWeeklyDigest,
      { pattern: '0 8 * * 1', tz: 'Europe/Paris' },
      {
        name: NOTIFICATION_JOBS.scheduleWeeklyDigest,
        opts: { attempts: 1, removeOnComplete: true, removeOnFail: { age: 7 * 86_400 } },
      },
    );
  }

  async process(job: Job<NotificationJob | undefined>): Promise<void> {
    switch (job.name) {
      case NOTIFICATION_JOBS.passwordReset:
        return this.passwordReset.handle((job.data as PasswordResetJob).email);
      case NOTIFICATION_JOBS.emailVerification:
        return this.emailVerification.handle(job.data as EmailVerificationJob);
      case NOTIFICATION_JOBS.accountExists:
        return this.emailVerification.accountExists(job.data as EmailVerificationJob);
      case NOTIFICATION_JOBS.leadReceived:
        return this.leads.leadReceived(job.data as LeadReceivedJob);
      case NOTIFICATION_JOBS.recoverLeadNotifications:
        await this.leads.recoverMissed();
        return;
      case NOTIFICATION_JOBS.leadFollowUp:
        return this.leads.followUp(job.data as LeadReceivedJob);
      case NOTIFICATION_JOBS.paymentFailed:
        return this.billing.paymentFailed(job.data as BillingNotificationJob);
      case NOTIFICATION_JOBS.sitePaused:
        return this.billing.sitePaused(job.data as BillingNotificationJob);
      case NOTIFICATION_JOBS.monthlyReport:
        return this.reports.send(job.data as MonthlyReportMailJob);
      case NOTIFICATION_JOBS.siteInvitation:
        return this.invitations.send(job.data as SiteInvitationJob);
      case NOTIFICATION_JOBS.appointmentBooked:
        return this.appointments.booked(job.data as AppointmentJob);
      case NOTIFICATION_JOBS.appointmentReminder:
        return this.appointments.reminder(job.data as AppointmentJob);
      case NOTIFICATION_JOBS.appointmentCancelled:
        return this.appointments.cancelled(job.data as AppointmentJob);
      case NOTIFICATION_JOBS.scheduleWeeklyDigest: {
        const week = parisDay(new Date());
        const siteIds = await this.digest.eligibleSiteIds();
        await this.queue.addBulk(
          siteIds.map((siteId) => ({
            name: NOTIFICATION_JOBS.weeklyDigest,
            data: { siteId, week },
            opts: { jobId: weeklyDigestJobId(siteId, week) },
          })),
        );
        this.logger.log(`Récaps hebdomadaires planifiés pour ${siteIds.length} site(s).`);
        return;
      }
      case NOTIFICATION_JOBS.weeklyDigest:
        return this.digest.send(job.data as WeeklyDigestJob);
      default:
        this.logger.warn(`Job inconnu ignoré : ${job.name}`);
    }
  }
}
