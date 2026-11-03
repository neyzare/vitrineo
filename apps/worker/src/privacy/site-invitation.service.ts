import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '@weboria/server-prisma';
import { generateOpaqueToken, sha256, type SiteInvitationJob } from '@weboria/server-queues';
import type { WorkerEnv } from '../config/env';
import { MailerService } from '../notifications/mailer.service';
import { invitationMail } from './privacy-emails';

/**
 * Envoi d'une invitation : tire le jeton, enregistre son empreinte (le lien précédent ne
 * fonctionne plus), puis envoie l'e-mail. Une nouvelle tentative refait les trois étapes :
 * seul le dernier lien envoyé est valable.
 */
@Injectable()
export class SiteInvitationService {
  private readonly logger = new Logger(SiteInvitationService.name);
  private readonly appUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailer: MailerService,
    config: ConfigService<WorkerEnv, true>,
  ) {
    this.appUrl = config.get('APP_URL', { infer: true });
  }

  async send({ siteId, invitationId }: SiteInvitationJob, now = new Date()): Promise<void> {
    const invitation = await this.prisma.siteInvitation.findFirst({
      where: { id: invitationId, siteId, acceptedAt: null, expiresAt: { gt: now } },
      select: {
        email: true,
        role: true,
        site: { select: { name: true, status: true } },
        invitedBy: { select: { firstName: true, lastName: true } },
      },
    });
    // Révoquée, acceptée, expirée ou site fermé entre-temps : plus rien à envoyer.
    if (!invitation || invitation.site.status === 'CLOSED') return;

    const token = generateOpaqueToken();
    const { count } = await this.prisma.siteInvitation.updateMany({
      where: { id: invitationId, siteId, acceptedAt: null },
      data: { tokenHash: sha256(token) },
    });
    if (!count) return;

    const inviter = invitation.invitedBy;
    await this.mailer.send(
      invitationMail({
        to: invitation.email,
        appUrl: this.appUrl,
        siteName: invitation.site.name,
        role: invitation.role,
        invitedBy: inviter ? `${inviter.firstName} ${inviter.lastName}`.trim() : null,
        link: `${this.appUrl}/invitation?jeton=${encodeURIComponent(token)}`,
      }),
    );
    this.logger.log(`Invitation ${invitationId} envoyée (site ${siteId})`);
  }
}
