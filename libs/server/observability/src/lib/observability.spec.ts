import type { ErrorEvent } from '@sentry/node';
import { httpSerializers, loggerOptions, sanitizeUrl } from './logging';
import { scrubEvent, sentryOptions } from './sentry';

describe('journaux', () => {
  it('masque les jetons dans les URL et garde le reste', () => {
    expect(sanitizeUrl('/api/internal/domains/check?domain=a.fr&token=secret')).toBe(
      '/api/internal/domains/check?domain=a.fr&token=[masqué]',
    );
    expect(sanitizeUrl('/invitation?jeton=abc')).toBe('/invitation?jeton=[masqué]');
    expect(sanitizeUrl('/api/health')).toBe('/api/health');
    expect(sanitizeUrl('https://apercu.weboria.fr/apercu/eyJzaXRl.abc/services')).toBe(
      'https://apercu.weboria.fr/apercu/[masqué]/services',
    );
    expect(sanitizeUrl('/rendez-vous/annuler/AbC123-_xyz?x=1')).toBe(
      '/rendez-vous/annuler/[masqué]?x=[masqué]',
    );
  });

  it('masque toute valeur de paramètre qui n’est pas connue comme sans risque', () => {
    // Recherche d'un prospect : nom ou téléphone, jamais en clair.
    expect(sanitizeUrl('/api/sites/x/leads?q=Dupont&status=NEW&page=2')).toBe(
      '/api/sites/x/leads?q=[masqué]&status=NEW&page=2',
    );
    expect(sanitizeUrl('/api/x?email=a@b.fr&phone=0600000000')).toBe(
      '/api/x?email=[masqué]&phone=[masqué]',
    );
    expect(sanitizeUrl('/rendez-vous?prestation=Coupe&jour=2026-10-14&heure=09:30')).toBe(
      '/rendez-vous?prestation=Coupe&jour=2026-10-14&heure=09:30',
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
        url: 'https://api.weboria.fr/api/internal/domains/check?token=secret',
        cookies: { weboria_session: 's' },
        headers: { cookie: 's', 'x-forwarded-for': '1.2.3.4', 'user-agent': 'ua' },
        query_string: 'token=secret',
      },
    } as ErrorEvent);
    expect(event.user).toEqual({ id: 'u1' });
    expect(event.request).toEqual({
      url: 'https://api.weboria.fr/api/internal/domains/check?token=[masqué]',
      headers: { 'user-agent': 'ua' },
    });
  });

  it('masque les adresses e-mail des messages, exceptions et fils d’Ariane', () => {
    const event = scrubEvent({
      type: undefined,
      message: 'Envoi à jean.dupont+devis@exemple.fr refusé',
      exception: { values: [{ type: 'Error', value: '550 <marie@plomberie.com>: mailbox full' }] },
      breadcrumbs: [{ message: 'SMTP RCPT TO:a.b@c.co' }, { message: 'GET /api/health' }],
    } as ErrorEvent);
    expect(event.message).toBe('Envoi à [e-mail] refusé');
    expect(event.exception?.values?.[0].value).toBe('550 <[e-mail]>: mailbox full');
    expect(event.breadcrumbs?.map((b) => b.message)).toEqual([
      'SMTP RCPT TO:[e-mail]',
      'GET /api/health',
    ]);
  });
});
