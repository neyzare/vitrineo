import { InjectQueue } from '@nestjs/bullmq';
import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '@weboria/server-prisma';
import {
  accountExistsDeduplication,
  emailVerificationDeduplication,
  type EmailVerificationJob,
  NOTIFICATION_JOBS,
  type PasswordResetJob,
  passwordResetDeduplication,
  QUEUES,
  sha256,
} from '@weboria/server-queues';
import type { AuthUser, MeResponse, SiteSummary } from '@weboria/shared-types';
import type { Queue } from 'bullmq';
import type Redis from 'ioredis';
import { REDIS } from '../common/redis.module';
import { ipFingerprint } from '../common/http/ip-fingerprint';
import type { ApiEnv } from '../config/env';
import type { LoginDto, ResetPasswordDto, SignupDto } from './dto/auth.dto';
import { PasswordHasher } from './password-hasher.service';
import { SessionService } from './session.service';
import { isUniqueViolation } from '../common/prisma-errors';

/** Fenêtre de comptage des échecs de connexion par e-mail. */
const LOGIN_FAILURE_WINDOW_SECONDS = 15 * 60;

export interface IssuedSession {
  token: string;
  expiresAt: Date;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly loginFailuresLimit: number;
  private readonly loginFailuresLimitPerEmail: number;
  private readonly ipHashSecret: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
    private readonly passwords: PasswordHasher,
    @Inject(REDIS) private readonly redis: Redis,
    @InjectQueue(QUEUES.notifications)
    private readonly notifications: Queue<PasswordResetJob | EmailVerificationJob>,
    config: ConfigService<ApiEnv, true>,
  ) {
    this.loginFailuresLimit = config.get('LOGIN_FAILURES_LIMIT', { infer: true });
    this.loginFailuresLimitPerEmail = config.get('LOGIN_FAILURES_LIMIT_PER_EMAIL', { infer: true });
    this.ipHashSecret = config.get('IP_HASH_SECRET', { infer: true });
  }

  /**
   * Crée le compte, sans ouvrir de session : la suite passe par l'e-mail, pour que la réponse
   * soit la même que l'adresse soit déjà inscrite ou non. Compte existant : jamais modifié, son
   * titulaire est prévenu (ou reçoit un nouveau lien s'il n'avait pas confirmé son adresse).
   */
  async signup(dto: SignupDto): Promise<void> {
    const passwordHash = await this.passwords.hash(dto.password);
    let user: { id: string; emailVerifiedAt: Date | null } | null;
    try {
      user = await this.prisma.user.create({
        data: {
          email: dto.email,
          passwordHash,
          firstName: dto.firstName,
          lastName: dto.lastName,
        },
        select: { id: true, emailVerifiedAt: true },
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      user = await this.prisma.user.findUnique({
        where: { email: dto.email },
        select: { id: true, emailVerifiedAt: true },
      });
    }
    if (!user) return;
    if (user.emailVerifiedAt) await this.notifyAccountExists(user.id);
    else await this.sendEmailVerification(user.id);
  }

  private async notifyAccountExists(userId: string): Promise<void> {
    try {
      await this.notifications.add(
        NOTIFICATION_JOBS.accountExists,
        { userId },
        { deduplication: accountExistsDeduplication(userId) },
      );
    } catch (error) {
      this.logger.error('Mise en file de l’avis « compte existant » impossible', error as Error);
    }
  }

  /** Envoie (ou renvoie) le lien de confirmation de l'adresse ; sans effet si déjà confirmée. */
  async sendEmailVerification(userId: string): Promise<void> {
    try {
      await this.notifications.add(
        NOTIFICATION_JOBS.emailVerification,
        { userId },
        { deduplication: emailVerificationDeduplication(userId) },
      );
    } catch (error) {
      this.logger.error('Mise en file de la vérification de l’adresse impossible', error as Error);
    }
  }

  /** Confirme l'adresse avec le jeton du lien (usage unique, durée limitée). */
  async verifyEmail(token: string, now = new Date()): Promise<void> {
    const tokenHash = sha256(token);
    const used = await this.prisma.verificationToken.updateMany({
      where: { tokenHash, purpose: 'EMAIL_VERIFY', usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now },
    });
    if (!used.count) {
      throw new BadRequestException(
        'Ce lien est invalide ou a expiré. Connectez-vous pour en recevoir un nouveau.',
      );
    }
    const { userId } = await this.prisma.verificationToken.findUniqueOrThrow({
      where: { tokenHash },
      select: { userId: true },
    });
    await this.prisma.user.updateMany({
      where: { id: userId, emailVerifiedAt: null },
      data: { emailVerifiedAt: now },
    });
  }

  /**
   * Connexion par e-mail et mot de passe. Même message et même temps de réponse que le
   * compte existe ou non. Au-delà de LOGIN_FAILURES_LIMIT échecs en 15 minutes pour un
   * e-mail depuis un même réseau, ou de LOGIN_FAILURES_LIMIT_PER_EMAIL tous réseaux
   * confondus, les tentatives sont refusées.
   */
  async login(
    dto: LoginDto,
    clientIp: string,
    userAgent?: string,
    previousToken?: string,
  ): Promise<IssuedSession> {
    // Compte les tentatives avant la vérification, de façon atomique : des requêtes lancées en
    // parallèle ne peuvent pas toutes passer le contrôle. Remis à zéro en cas de succès.
    // Deux compteurs : par e-mail et réseau (un tiers ne bloque que son propre réseau), et par
    // e-mail tous réseaux confondus, avec un plafond bien plus haut (force brute répartie).
    const networkKey = loginFailureKey(dto.email, ipFingerprint(this.ipHashSecret, clientIp));
    const emailKey = loginFailureKey(dto.email);
    const [[, fromNetwork], , [, overall]] = (await this.redis
      .multi()
      .incr(networkKey)
      .expire(networkKey, LOGIN_FAILURE_WINDOW_SECONDS, 'NX')
      .incr(emailKey)
      .expire(emailKey, LOGIN_FAILURE_WINDOW_SECONDS, 'NX')
      .exec()) as [Error | null, number][];
    if (fromNetwork > this.loginFailuresLimit || overall > this.loginFailuresLimitPerEmail) {
      throw new HttpException(
        'Trop de tentatives. Réessayez dans quelques minutes.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      select: { id: true, passwordHash: true, emailVerifiedAt: true },
    });
    const valid = await this.passwords.verifyOrWaste(user?.passwordHash, dto.password);
    // Adresse pas encore confirmée : même refus qu'un mauvais mot de passe. Un message propre
    // révélerait, après une inscription, si l'adresse était déjà prise.
    if (user && valid && !user.emailVerifiedAt) await this.sendEmailVerification(user.id);
    if (!user || !valid || !user.emailVerifiedAt) {
      throw new UnauthorizedException(
        'E-mail ou mot de passe incorrect. Si vous venez de créer votre compte, confirmez d’abord votre adresse avec le lien reçu par e-mail.',
      );
    }

    await this.redis.del(networkKey, emailKey);
    if (previousToken) await this.sessions.revokeToken(previousToken);
    return this.sessions.create(user.id, userAgent);
  }

  logout(token: string | undefined): Promise<void> {
    return token ? this.sessions.revokeToken(token) : Promise.resolve();
  }

  /** Utilisateur et sites accessibles (hors sites fermés), en une requête. */
  async me(userId: string): Promise<MeResponse> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        phone: true,
        passwordHash: true,
        emailVerifiedAt: true,
        memberships: {
          where: { site: { status: { not: 'CLOSED' } } },
          orderBy: { createdAt: 'asc' },
          select: {
            role: true,
            site: {
              select: {
                id: true,
                name: true,
                slug: true,
                status: true,
                domains: {
                  where: { isPrimary: true, status: { in: ['ACTIVE', 'VERIFIED'] } },
                  select: { hostname: true },
                  take: 1,
                },
              },
            },
          },
        },
      },
    });

    const authUser: AuthUser = {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      phone: user.phone,
      hasPassword: user.passwordHash !== null,
      emailVerified: user.emailVerifiedAt !== null,
    };
    const sites: SiteSummary[] = user.memberships.map(({ role, site }) => ({
      id: site.id,
      name: site.name,
      slug: site.slug,
      status: site.status,
      role,
      primaryDomain: site.domains[0]?.hostname ?? null,
    }));
    return { user: authUser, sites };
  }

  /**
   * Demande de réinitialisation : met toujours en file l'e-mail seul, qu'un compte existe ou
   * non (même temps de réponse, aucun jeton dans Redis). Au plus une demande par e-mail et
   * par 5 minutes (dédoublonnement BullMQ). Un échec de mise en file est journalisé, jamais révélé.
   */
  async requestPasswordReset(email: string): Promise<void> {
    try {
      await this.notifications.add(
        NOTIFICATION_JOBS.passwordReset,
        { email },
        { deduplication: passwordResetDeduplication(sha256(email)) },
      );
    } catch (error) {
      this.logger.error('Mise en file de la réinitialisation impossible', error as Error);
    }
  }

  /**
   * Réinitialise le mot de passe : consomme le jeton de façon atomique (usage unique), change
   * le hash, confirme l'e-mail, révoque toutes les sessions et les autres jetons.
   */
  async resetPassword(dto: ResetPasswordDto): Promise<void> {
    const tokenHash = sha256(dto.token);
    const now = new Date();
    const invalid = new BadRequestException(
      'Ce lien est invalide ou a expiré. Faites une nouvelle demande.',
    );

    // Jeton vérifié avant le hachage Argon2 (coûteux) : un jeton bidon ne coûte qu'une requête.
    const candidate = await this.prisma.verificationToken.findUnique({
      where: { tokenHash },
      select: { purpose: true, usedAt: true, expiresAt: true, user: { select: { email: true } } },
    });
    if (
      !candidate ||
      candidate.purpose !== 'PASSWORD_RESET' ||
      candidate.usedAt ||
      candidate.expiresAt <= now
    ) {
      throw invalid;
    }
    const passwordHash = await this.passwords.hash(dto.password);

    await this.prisma.$transaction(async (tx) => {
      const token = await tx.verificationToken.findUnique({
        where: { tokenHash },
        select: { id: true, userId: true, purpose: true },
      });
      const consumed = token
        ? await tx.verificationToken.updateMany({
            where: {
              id: token.id,
              purpose: 'PASSWORD_RESET',
              usedAt: null,
              expiresAt: { gt: now },
            },
            data: { usedAt: now },
          })
        : { count: 0 };
      if (!token || consumed.count !== 1) {
        throw invalid;
      }

      await tx.user.update({
        where: { id: token.userId },
        data: { passwordHash, emailVerifiedAt: now },
      });
      await this.sessions.revokeAllForUser(token.userId, tx);
      await tx.verificationToken.deleteMany({
        where: { userId: token.userId, purpose: 'PASSWORD_RESET', id: { not: token.id } },
      });
    });
    // Le compte a prouvé la possession de l'adresse : on lève le blocage tous réseaux confondus
    // (les compteurs par réseau expirent d'eux-mêmes en 15 minutes).
    await this.redis.del(loginFailureKey(candidate.user.email));
  }
}

/** Compteur d'échecs d'un e-mail (tous réseaux), ou d'un e-mail depuis un réseau. */
function loginFailureKey(email: string, network?: string): string {
  return network ? `login-fail:${sha256(email)}:${network}` : `login-fail:${sha256(email)}`;
}
