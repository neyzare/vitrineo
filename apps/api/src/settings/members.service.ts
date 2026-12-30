import { InjectQueue } from '@nestjs/bullmq';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '@weboria/server-prisma';
import {
  generateOpaqueToken,
  NOTIFICATION_JOBS,
  QUEUES,
  sha256,
  type SiteInvitationJob,
} from '@weboria/server-queues';
import {
  type AcceptInvitationResponse,
  INVITATION_TTL_DAYS,
  type InvitationPreviewResponse,
  MAX_SITE_MEMBERS,
  SETTINGS_ERRORS,
  type SiteInvitationItem,
  type SiteMembersResponse,
} from '@weboria/shared-types';
import type { Queue } from 'bullmq';
import type Redis from 'ioredis';
import { REDIS } from '../common/redis.module';
import type { RequestUser } from '../common/http/request';
import type { InviteMemberDto } from './settings.dto';

const DAY_MS = 86_400_000;
/** Invitations par compte et par jour : inviter puis annuler en boucle n'envoie pas d'e-mails en masse. */
export const INVITATIONS_PER_DAY = 20;

const INVITATION_SELECT = {
  id: true,
  email: true,
  role: true,
  expiresAt: true,
  createdAt: true,
} as const;

/**
 * Onglet Accès : collaborateurs d'un site et invitations. Toutes les méthodes à `siteId`
 * reçoivent celui du SiteAccessGuard ; l'acceptation, elle, part du jeton du lien et de
 * l'utilisateur connecté.
 */
@Injectable()
export class MembersService {
  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(QUEUES.notifications) private readonly notifications: Queue<SiteInvitationJob>,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async list(siteId: string, userId: string, now = new Date()): Promise<SiteMembersResponse> {
    const [members, invitations] = await Promise.all([
      this.prisma.siteMember.findMany({
        where: { siteId },
        orderBy: { createdAt: 'asc' },
        select: {
          role: true,
          createdAt: true,
          user: { select: { id: true, firstName: true, lastName: true, email: true } },
        },
      }),
      this.pendingInvitations(siteId, now),
    ]);
    return {
      members: members.map(({ role, createdAt, user }) => ({
        userId: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        role,
        isMe: user.id === userId,
        createdAt: createdAt.toISOString(),
      })),
      invitations: invitations.map(toInvitationItem),
    };
  }

  /**
   * Invite (ou réinvite) une adresse. Le jeton enregistré ici n'est qu'une empreinte d'un
   * jeton jeté : le worker tire le vrai jeton et le met dans l'e-mail.
   */
  async invite(
    siteId: string,
    inviterId: string,
    dto: InviteMemberDto,
    now = new Date(),
  ): Promise<SiteInvitationItem> {
    const [alreadyMember, members, pending] = await Promise.all([
      this.prisma.siteMember.count({ where: { siteId, user: { email: dto.email } } }),
      this.prisma.siteMember.count({ where: { siteId } }),
      this.prisma.siteInvitation.count({
        where: { siteId, acceptedAt: null, expiresAt: { gt: now }, email: { not: dto.email } },
      }),
    ]);
    if (alreadyMember) {
      throw new ConflictException('Cette personne a déjà accès à votre espace.');
    }
    if (members + pending >= MAX_SITE_MEMBERS) {
      throw new BadRequestException(
        `Votre espace compte déjà ${MAX_SITE_MEMBERS} accès (invitations en attente comprises).`,
      );
    }
    await this.countInvitation(inviterId, now);

    const data = {
      role: dto.role,
      invitedById: inviterId,
      expiresAt: new Date(now.getTime() + INVITATION_TTL_DAYS * DAY_MS),
      acceptedAt: null,
      createdAt: now,
    };
    // Un renvoi garde le lien déjà envoyé valable : seul le worker change le jeton, au moment
    // d'envoyer le nouvel e-mail.
    const invitation = await this.prisma.siteInvitation.upsert({
      where: { siteId_email: { siteId, email: dto.email } },
      create: { siteId, email: dto.email, tokenHash: sha256(generateOpaqueToken()), ...data },
      update: data,
      select: INVITATION_SELECT,
    });
    // Un envoi par invitation et par minute : un double clic n'envoie pas deux e-mails.
    await this.notifications.add(
      NOTIFICATION_JOBS.siteInvitation,
      { siteId, invitationId: invitation.id },
      { jobId: `site-invitation-${invitation.id}-${Math.floor(now.getTime() / 60_000)}` },
    );
    return toInvitationItem(invitation);
  }

  private async countInvitation(inviterId: string, now: Date): Promise<void> {
    const key = `invitations:${inviterId}:${now.toISOString().slice(0, 10)}`;
    const [[, count]] = (await this.redis.multi().incr(key).expire(key, 86_400, 'NX').exec()) as [
      [Error | null, number],
      [Error | null, number],
    ];
    if (count > INVITATIONS_PER_DAY) {
      throw new HttpException(
        `${INVITATIONS_PER_DAY} invitations par jour au plus. Réessayez demain.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  async revoke(siteId: string, invitationId: string): Promise<void> {
    const { count } = await this.prisma.siteInvitation.deleteMany({
      where: { id: invitationId, siteId, acceptedAt: null },
    });
    if (!count) throw new NotFoundException('Cette invitation est introuvable.');
  }

  /**
   * Retire l'accès d'un collaborateur. Un propriétaire n'est jamais retiré par cette voie :
   * ni par lui-même, ni par un autre propriétaire.
   */
  async remove(siteId: string, actorId: string, userId: string): Promise<void> {
    if (userId === actorId) {
      throw new BadRequestException('Vous ne pouvez pas retirer votre propre accès.');
    }
    const { count } = await this.prisma.siteMember.deleteMany({
      where: { siteId, userId, role: 'EDITOR' },
    });
    if (!count) throw new NotFoundException('Ce collaborateur est introuvable.');
  }

  /** Lien d'invitation : ce que la page montre avant l'acceptation. */
  async preview(token: string, now = new Date()): Promise<InvitationPreviewResponse> {
    const invitation = await this.findValid(token, now);
    const inviter = invitation.invitedBy;
    return {
      siteName: invitation.site.name,
      email: invitation.email,
      role: invitation.role,
      invitedBy: inviter ? `${inviter.firstName} ${inviter.lastName}`.trim() : null,
    };
  }

  /**
   * Acceptation par le compte connecté, qui doit avoir l'adresse invitée. Le jeton est
   * consommé de façon atomique (usage unique) dans la transaction qui crée l'accès.
   */
  async accept(
    user: RequestUser,
    token: string,
    now = new Date(),
  ): Promise<AcceptInvitationResponse> {
    const invitation = await this.findValid(token, now);
    if (invitation.email !== user.email) {
      throw new ForbiddenException({
        message: `Cette invitation est destinée à ${invitation.email}. Connectez-vous avec cette adresse.`,
        code: SETTINGS_ERRORS.invitationEmailMismatch,
      });
    }
    await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.siteInvitation.updateMany({
        where: { id: invitation.id, acceptedAt: null, expiresAt: { gt: now } },
        data: { acceptedAt: now },
      });
      if (consumed.count !== 1) throw invalidInvitation();
      // Plafond revérifié : des invitations envoyées avant d'autres arrivées ne le dépassent pas.
      const members = await tx.siteMember.count({ where: { siteId: invitation.siteId } });
      if (members >= MAX_SITE_MEMBERS) {
        throw new BadRequestException(
          'Cet espace compte déjà le nombre maximal d’accès. Demandez au propriétaire d’en libérer un.',
        );
      }
      await tx.siteMember.upsert({
        where: { siteId_userId: { siteId: invitation.siteId, userId: user.id } },
        create: { siteId: invitation.siteId, userId: user.id, role: invitation.role },
        update: {},
      });
    });
    return { siteId: invitation.siteId };
  }

  private pendingInvitations(siteId: string, now: Date) {
    return this.prisma.siteInvitation.findMany({
      where: { siteId, acceptedAt: null, expiresAt: { gt: now } },
      orderBy: { createdAt: 'asc' },
      select: INVITATION_SELECT,
    });
  }

  private async findValid(token: string, now: Date) {
    const invitation = await this.prisma.siteInvitation.findUnique({
      where: { tokenHash: sha256(token) },
      select: {
        id: true,
        siteId: true,
        email: true,
        role: true,
        acceptedAt: true,
        expiresAt: true,
        site: { select: { name: true, status: true } },
        invitedBy: { select: { firstName: true, lastName: true } },
      },
    });
    if (
      !invitation ||
      invitation.acceptedAt ||
      invitation.expiresAt <= now ||
      invitation.site.status === 'CLOSED'
    ) {
      throw invalidInvitation();
    }
    return invitation;
  }
}

function invalidInvitation(): NotFoundException {
  return new NotFoundException({
    message: 'Ce lien d’invitation est invalide ou a expiré. Demandez une nouvelle invitation.',
    code: SETTINGS_ERRORS.invitationInvalid,
  });
}

function toInvitationItem(row: {
  id: string;
  email: string;
  role: SiteInvitationItem['role'];
  expiresAt: Date;
  createdAt: Date;
}): SiteInvitationItem {
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    expiresAt: row.expiresAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}
