import type { ExecutionContext } from '@nestjs/common';
import { UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { INTERNAL_TOKEN_HEADER } from '@weboria/shared-types';
import type { ApiEnv } from '../config/env';
import { InternalQueryTokenGuard, InternalTokenGuard } from './internal-token.guard';

const CURRENT = 'a'.repeat(32);
const NEXT = 'b'.repeat(32);

function config(next?: string): ConfigService<ApiEnv, true> {
  const values: Record<string, string | undefined> = {
    INTERNAL_API_TOKEN: CURRENT,
    INTERNAL_API_TOKEN_NEXT: next,
  };
  return { get: (key: string) => values[key] } as unknown as ConfigService<ApiEnv, true>;
}

function context(headers: Record<string, unknown>, query: Record<string, unknown> = {}) {
  return {
    switchToHttp: () => ({ getRequest: () => ({ headers, query }) }),
  } as unknown as ExecutionContext;
}

describe('jeton interne', () => {
  it('accepte le jeton courant, refuse un jeton inconnu ou absent (en-tête)', () => {
    const guard = new InternalTokenGuard(config());
    expect(guard.canActivate(context({ [INTERNAL_TOKEN_HEADER]: CURRENT }))).toBe(true);
    expect(() => guard.canActivate(context({ [INTERNAL_TOKEN_HEADER]: NEXT }))).toThrow(
      UnauthorizedException,
    );
    expect(() => guard.canActivate(context({}))).toThrow(UnauthorizedException);
    expect(() => guard.canActivate(context({ [INTERNAL_TOKEN_HEADER]: '' }))).toThrow(
      UnauthorizedException,
    );
  });

  it('accepte aussi le jeton suivant pendant une rotation', () => {
    const guard = new InternalTokenGuard(config(NEXT));
    expect(guard.canActivate(context({ [INTERNAL_TOKEN_HEADER]: CURRENT }))).toBe(true);
    expect(guard.canActivate(context({ [INTERNAL_TOKEN_HEADER]: NEXT }))).toBe(true);
    expect(() => guard.canActivate(context({ [INTERNAL_TOKEN_HEADER]: 'c'.repeat(32) }))).toThrow(
      UnauthorizedException,
    );
  });

  it('applique la même règle au jeton de la query (ask de Caddy)', () => {
    const guard = new InternalQueryTokenGuard(config(NEXT));
    expect(guard.canActivate(context({}, { token: NEXT }))).toBe(true);
    expect(() => guard.canActivate(context({}, { token: 'inconnu' }))).toThrow(
      UnauthorizedException,
    );
    expect(() => guard.canActivate(context({}, {}))).toThrow(UnauthorizedException);
  });
});
