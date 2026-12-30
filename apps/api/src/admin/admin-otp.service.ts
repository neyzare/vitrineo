import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ADMIN_ERRORS } from '@vitrio/shared-types';
import type Redis from 'ioredis';
import type { RequestUser } from '../common/http/request';
import { REDIS } from '../common/redis.module';
import type { ApiEnv } from '../config/env';
import { matchTotp } from './totp';

const UNLOCK_SECONDS = 12 * 60 * 60;
const ATTEMPTS = 5;
const ATTEMPTS_WINDOW_SECONDS = 15 * 60;

/**
 * Second facteur de l'administration : code d'une application d'authentification
 * (`ADMIN_TOTP_SECRET`), valable 12 h pour la session qui l'a saisi. Sans secret
 * (développement seulement, refusé en production), aucun code n'est demandé.
 */
@Injectable()
export class AdminOtpService {
  private readonly logger = new Logger('Administration');
  private readonly secret: string | undefined;

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    config: ConfigService<ApiEnv, true>,
  ) {
    this.secret = config.get('ADMIN_TOTP_SECRET', { infer: true });
  }

  async unlocked(user: RequestUser): Promise<boolean> {
    return !this.secret || (await this.redis.exists(unlockKey(user.sessionId))) === 1;
  }

  async unlock(user: RequestUser, code: string): Promise<void> {
    if (!this.secret) return;
    // Compté avant la vérification : des requêtes parallèles ne passent pas toutes.
    const failures = `admin-otp-fail:${user.id}`;
    const [[, attempts]] = (await this.redis
      .multi()
      .incr(failures)
      .expire(failures, ATTEMPTS_WINDOW_SECONDS, 'NX')
      .exec()) as [[Error | null, number], [Error | null, number]];
    if (attempts > ATTEMPTS) {
      throw new HttpException(
        'Trop de tentatives. Réessayez dans quelques minutes.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const step = matchTotp(this.secret, code);
    // Usage unique : un code observé ne peut pas être rejoué.
    const fresh =
      step !== null &&
      (await this.redis.set(`admin-otp-used:${user.id}:${step}`, '1', 'EX', 120, 'NX')) === 'OK';
    if (!fresh) {
      this.logger.warn(`Code refusé (utilisateur ${user.id})`);
      throw new ForbiddenException({
        message: 'Code incorrect ou déjà utilisé.',
        code: ADMIN_ERRORS.otpInvalid,
      });
    }
    await this.redis
      .multi()
      .set(unlockKey(user.sessionId), '1', 'EX', UNLOCK_SECONDS)
      .del(failures)
      .exec();
    this.logger.log(`Espace déverrouillé (utilisateur ${user.id})`);
  }
}

const unlockKey = (sessionId: string): string => `admin-unlocked:${sessionId}`;
