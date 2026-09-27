import { ForbiddenException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { originCheck } from './security.middleware';

const check = originCheck('http://localhost:4200', ['/api/webhooks/stripe']);

function run(method: string, path: string, headers: Record<string, string>): unknown {
  const next = vi.fn();
  const req = {
    method,
    path,
    get: (name: string) => headers[name.toLowerCase()],
  } as unknown as Request;
  check(req, {} as Response, next);
  return next.mock.calls[0]?.[0];
}

describe('originCheck', () => {
  it('laisse passer les lectures sans vérifier l’origine', () => {
    expect(run('GET', '/api/auth/me', {})).toBeUndefined();
  });

  it('accepte exactement l’origine du dashboard, par Origin ou à défaut Referer', () => {
    expect(run('POST', '/api/auth/login', { origin: 'http://localhost:4200' })).toBeUndefined();
    expect(
      run('POST', '/api/auth/login', { referer: 'http://localhost:4200/connexion' }),
    ).toBeUndefined();
  });

  it.each([
    ['sans en-tête', {}],
    ['Origin null', { origin: 'null' }],
    ['autre site', { origin: 'https://pirate.example' }],
    ['sous-domaine piégé', { origin: 'http://localhost:4200.pirate.example' }],
    ['autre port', { origin: 'http://localhost:4201' }],
  ])('refuse une requête qui modifie : %s', (_label, headers) => {
    expect(run('POST', '/api/auth/login', headers)).toBeInstanceOf(ForbiddenException);
  });

  it('n’exempte que le chemin exact et ses sous-chemins', () => {
    expect(run('POST', '/api/webhooks/stripe', {})).toBeUndefined();
    expect(run('POST', '/api/webhooks/stripe/events', {})).toBeUndefined();
    expect(run('POST', '/api/webhooks/stripe-pirate', {})).toBeInstanceOf(ForbiddenException);
  });
});
