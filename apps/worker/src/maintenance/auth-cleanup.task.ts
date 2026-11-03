import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '@weboria/server-prisma';

/** Sessions révoquées gardées une semaine (diagnostic), puis supprimées. */
const REVOKED_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Purge horaire des sessions et jetons expirés (index `expiresAt`). Idempotente : sans
 * danger si plusieurs workers tournent en même temps.
 */
@Injectable()
export class AuthCleanupTask {
  private readonly logger = new Logger(AuthCleanupTask.name);

  constructor(private readonly prisma: PrismaService) {}

  @Cron(CronExpression.EVERY_HOUR)
  run(): Promise<void> {
    return this.purge(new Date());
  }

  async purge(now: Date): Promise<void> {
    const revokedBefore = new Date(now.getTime() - REVOKED_RETENTION_MS);
    const [sessions, tokens] = await this.prisma.$transaction([
      this.prisma.session.deleteMany({
        where: { OR: [{ expiresAt: { lt: now } }, { revokedAt: { lt: revokedBefore } }] },
      }),
      this.prisma.verificationToken.deleteMany({
        where: { OR: [{ expiresAt: { lt: now } }, { usedAt: { not: null } }] },
      }),
    ]);
    if (sessions.count || tokens.count) {
      this.logger.log(`Purge : ${sessions.count} session(s), ${tokens.count} jeton(s)`);
    }
  }
}
