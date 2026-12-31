import type { ErrorEvent } from '@sentry/node';
import { httpSerializers, loggerOptions, sanitizeUrl } from './logging';
import { scrubEvent, sentryOptions } from './sentry';

describe('journaux', () => {
  it('masque les jetons dans les URL et garde le reste', () => {
    expect(sanitizeUrl('/api/internal/domains/check?domain=a.fr&token=secret')).toBe(
      '/api/internal/domains/check?domain=a.fr&token=[masqué]',
    );
    expect(sanitizeUrl('/invitation?jeton=abc')).toBe('/invitation?jeton=[masqué]');
    expect(sanitizeUrl('/api/auth/google?redirect=%2Finvitation%3Ftoken%3Dabc')).toBe(
      '/api/auth/google?redirect=[masqué]',
    );
    expect(sanitizeUrl('/api/health')).toBe('/api/health');
    expect(sanitizeUrl('https://apercu.vitrio.fr/apercu/eyJzaXRl.abc/services')).toBe(
      'https://apercu.vitrio.fr/apercu/[masqué]/services',
    );
  });

  it('ne sérialise ni en-têtes ni adresse IP', () => {
    const req = httpSerializers.req({
      id: 1,
      method: 'GET',
      url: '/x?token=t',
      ...({ headers: { cookie: 'a' }, remoteAddress: '1.2.3.4' } as object),
    });
    expect(req).toEqual({ id: 1, method: 'GET', url: '/x?token=[masqué]' });
  });

  it('écrit du JSON en production et masque cookies et IP', () => {
    const options = loggerOptions({ service: 'api', production: true });
    expect(options.transport).toBeUndefined();
    expect(options.base).toEqual({ service: 'api' });
    const redact = options.redact as { paths: string[] };
    expect(redact.paths).toEqual(
      expect.arrayContaining([
        'req.headers.cookie',
        'req.remoteAddress',
        'req.headers["x-forwarded-for"]',
      ]),
    );
  });
});

describe('Sentry', () => {
  it('reste désactivé sans DSN', () => {
    expect(sentryOptions({}, 'api')).toBeNull();
  });

  it('n’envoie aucune donnée personnelle', () => {
    const options = sentryOptions(
      { SENTRY_DSN: 'https://k@o.ingest.sentry.io/1', APP_VERSION: 'abc' },
      'worker',
    );
    expect(options).toMatchObject({
      release: 'abc',
      tracesSampleRate: 0,
      dataCollection: { userInfo: false, cookies: false, urlQueryParams: false, httpBodies: [] },
    });
    const event = scrubEvent({
      type: undefined,
      user: { ip_address: '1.2.3.4', email: 'a@b.c', id: 'u1' },
      request: {
        url: 'https://api.vitrio.fr/api/internal/domains/check?token=secret',
        cookies: { vitrio_session: 's' },
        headers: { cookie: 's', 'x-forwarded-for': '1.2.3.4', 'user-agent': 'ua' },
        query_string: 'token=secret',
      },
    } as ErrorEvent);
    expect(event.user).toEqual({ id: 'u1' });
    expect(event.request).toEqual({
      url: 'https://api.vitrio.fr/api/internal/domains/check?token=[masqué]',
      headers: { 'user-agent': 'ua' },
    });
  });
});
