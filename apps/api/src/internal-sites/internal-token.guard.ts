import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, timingSafeEqual } from 'node:crypto';
import { INTERNAL_TOKEN_HEADER } from '@weboria/shared-types';
import type { AppRequest } from '../common/http/request';
import type { ApiEnv } from '../config/env';

/**
 * Routes internes (`/api/internal/*`), appelées par les autres services Weboria (SSR des
 * sites). Elles ne sont pas exposées par le proxy ; le jeton est une seconde barrière.
 * Comparaison à temps constant, sur des empreintes de même longueur.
 */
@Injectable()
export class InternalTokenGuard implements CanActivate {
  private readonly expected: Buffer[];

  constructor(config: ConfigService<ApiEnv, true>) {
    this.expected = acceptedTokens(config);
  }

  canActivate(context: ExecutionContext): boolean {
    const header = context.switchToHttp().getRequest<AppRequest>().headers[INTERNAL_TOKEN_HEADER];
    if (typeof header !== 'string' || !matches(header, this.expected)) {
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
  private readonly expected: Buffer[];

  constructor(config: ConfigService<ApiEnv, true>) {
    this.expected = acceptedTokens(config);
  }

  canActivate(context: ExecutionContext): boolean {
    const token = context.switchToHttp().getRequest<AppRequest>().query['token'];
    if (typeof token !== 'string' || !matches(token, this.expected)) {
      throw new UnauthorizedException();
    }
    return true;
  }
}

/** Jeton courant, et le suivant pendant une rotation (`INTERNAL_API_TOKEN_NEXT`). */
function acceptedTokens(config: ConfigService<ApiEnv, true>): Buffer[] {
  const next = config.get('INTERNAL_API_TOKEN_NEXT', { infer: true });
  return [config.get('INTERNAL_API_TOKEN', { infer: true }), ...(next ? [next] : [])].map(digest);
}

/** Comparaison à temps constant avec chaque jeton accepté (toutes évaluées). */
function matches(candidate: string, expected: readonly Buffer[]): boolean {
  const value = digest(candidate);
  return expected.map((token) => timingSafeEqual(value, token)).includes(true);
}

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}
