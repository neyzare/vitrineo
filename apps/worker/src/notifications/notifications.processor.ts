import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { NOTIFICATION_JOBS, type PasswordResetJob, QUEUES } from '@vitrio/server-queues';
import type { Job } from 'bullmq';
import { PasswordResetService } from './password-reset.service';

/** File `notifications` : e-mails transactionnels (SMS et push aux étapes suivantes). */
@Processor(QUEUES.notifications)
export class NotificationsProcessor extends WorkerHost {
  private readonly logger = new Logger(NotificationsProcessor.name);

  constructor(private readonly passwordReset: PasswordResetService) {
    super();
  }

  async process(job: Job<PasswordResetJob>): Promise<void> {
    switch (job.name) {
      case NOTIFICATION_JOBS.passwordReset:
        return this.passwordReset.handle(job.data.email);
      default:
        this.logger.warn(`Job inconnu ignoré : ${job.name}`);
    }
  }
}
