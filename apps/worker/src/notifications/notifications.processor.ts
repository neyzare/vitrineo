import { BillingMailService } from '../billing/billing-mail.service';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import {
  type BillingNotificationJob,
  type LeadReceivedJob,
  NOTIFICATION_JOBS,
  type NotificationJob,
  type PasswordResetJob,
  QUEUES,
} from '@vitrio/server-queues';
import type { Job } from 'bullmq';
import { LeadNotificationsService } from '../leads/lead-notifications.service';
import { PasswordResetService } from './password-reset.service';

/** File `notifications` : e-mails et SMS transactionnels (push à une étape suivante). */
@Processor(QUEUES.notifications)
export class NotificationsProcessor extends WorkerHost {
  private readonly logger = new Logger(NotificationsProcessor.name);

  constructor(
    private readonly passwordReset: PasswordResetService,
    private readonly leads: LeadNotificationsService,
    private readonly billing: BillingMailService,
  ) {
    super();
  }

  async process(job: Job<NotificationJob>): Promise<void> {
    switch (job.name) {
      case NOTIFICATION_JOBS.passwordReset:
        return this.passwordReset.handle((job.data as PasswordResetJob).email);
      case NOTIFICATION_JOBS.leadReceived:
        return this.leads.leadReceived(job.data as LeadReceivedJob);
      case NOTIFICATION_JOBS.leadFollowUp:
        return this.leads.followUp(job.data as LeadReceivedJob);
      case NOTIFICATION_JOBS.paymentFailed:
        return this.billing.paymentFailed(job.data as BillingNotificationJob);
      case NOTIFICATION_JOBS.sitePaused:
        return this.billing.sitePaused(job.data as BillingNotificationJob);
      default:
        this.logger.warn(`Job inconnu ignoré : ${job.name}`);
    }
  }
}
