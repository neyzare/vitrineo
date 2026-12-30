import { ForbiddenException, HttpException, HttpStatus, Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '@weboria/server-prisma';
import { SETTINGS_ERRORS } from '@weboria/shared-types';
import type Redis from 'ioredis';
import { REDIS } from '../common/redis.module';
import { PasswordHasher } from './password-hasher.service';

/** Connexion Google récente exigée d'un compte sans mot de passe. */
const REAUTH_WINDOW_MS = 15 * 60_000;
/** Mots de passe faux par compte et par fenêtre : une session volée ne sert pas à le deviner. */
export const REAUTH_ATTEMPTS = 5;
const ATTEMPTS_WINDOW_SECONDS = 15 * 60;

export interface Reauth {
  userId: string;
  sessionId: string;
  password?: string;
}

/**
 * Nouvelle authentification avant une action irréversible (suppression du compte, code de
 * transfert d'un domaine) : une session volée ne suffit pas. Mot de passe pour un compte qui
 * en a un ; sinon (compte Google seul), connexion de moins de 15 minutes.
 */
@Injectable()
export class ReauthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordHasher,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async assert({ userId, sessionId, password }: Reauth, now = new Date()): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { passwordHash: true },
    });
    if (user.passwordHash) {
      // Compté avant la vérification : des requêtes parallèles ne passent pas toutes.
      const key = `reauth-fail:${userId}`;
      const [[, attempts]] = (await this.redis
        .multi()
        .incr(key)
        .expire(key, ATTEMPTS_WINDOW_SECONDS, 'NX')
        .exec()) as [[Error | null, number], [Error | null, number]];
      if (attempts > REAUTH_ATTEMPTS) {
        throw new HttpException(
          'Trop de tentatives. Réessayez dans quelques minutes.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      if (!(await this.passwords.verifyOrWaste(user.passwordHash, password ?? ''))) {
        throw new ForbiddenException('Mot de passe incorrect.');
      }
      await this.redis.del(key);
      return;
    }
    const session = await this.prisma.session.findUnique({
      where: { id: sessionId },
      select: { createdAt: true },
    });
    if (!session || now.getTime() - session.createdAt.getTime() > REAUTH_WINDOW_MS) {
      throw new ForbiddenException({
        message: 'Par sécurité, reconnectez-vous avec Google, puis recommencez.',
        code: SETTINGS_ERRORS.reauthRequired,
      });
    }
  }
}
