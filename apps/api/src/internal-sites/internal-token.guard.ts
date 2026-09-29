import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, timingSafeEqual } from 'node:crypto';
import { INTERNAL_TOKEN_HEADER } from '@vitrio/shared-types';
import type { AppRequest } from '../common/http/request';
import type { ApiEnv } from '../config/env';

/**
 * Routes internes (`/api/internal/*`), appelées par les autres services Vitrio (SSR des
 * sites). Elles ne sont pas exposées par le proxy ; le jeton est une seconde barrière.
 * Comparaison à temps constant, sur des empreintes de même longueur.
 */
@Injectable()
export class InternalTokenGuard implements CanActivate {
  private readonly expected: Buffer;

  constructor(config: ConfigService<ApiEnv, true>) {
    this.expected = digest(config.get('INTERNAL_API_TOKEN', { infer: true }));
  }

  canActivate(context: ExecutionContext): boolean {
    const header = context.switchToHttp().getRequest<AppRequest>().headers[INTERNAL_TOKEN_HEADER];
    if (typeof header !== 'string' || !timingSafeEqual(digest(header), this.expected)) {
      throw new UnauthorizedException();
    }
    return true;
  }
}

/**
 * Variante pour Caddy (`on_demand_tls ask`), qui ne peut pas envoyer d'en-tête : le jeton est
 * dans l'URL configurée (`?token=`), Caddy y ajoute `&domain=`. Réservée à cette route.
 */
@Injectable()
export class InternalQueryTokenGuard implements CanActivate {
  private readonly expected: Buffer;

  constructor(config: ConfigService<ApiEnv, true>) {
    this.expected = digest(config.get('INTERNAL_API_TOKEN', { infer: true }));
  }

  canActivate(context: ExecutionContext): boolean {
    const token = context.switchToHttp().getRequest<AppRequest>().query['token'];
    if (typeof token !== 'string' || !timingSafeEqual(digest(token), this.expected)) {
      throw new UnauthorizedException();
    }
    return true;
  }
}

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}
