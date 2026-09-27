import { isSpamTrap, submitLead, toEventRequest, toLeadRequest } from './lead-form';

const env = {
  production: false,
  hosting: { name: 'h', address: 'a', phone: 'p' },
  internalApiUrl: 'http://api/api',
  internalApiToken: 'jeton',
};

describe('toLeadRequest', () => {
  it('prend le site dans le Host, jamais dans le formulaire', () => {
    const request = toLeadRequest(
      {
        siteId: 'autre-site',
        host: 'pirate.fr',
        name: ' Sophie Lambert ',
        phone: '06 45 78 12 90',
        email: '',
        subject: 'Dépannage',
        message: 'Fuite',
        isUrgent: 'oui',
        landingPath: '/',
        referrer: 'https://www.google.com/',
        pagesViewed: '/,/mentions-legales,https://ailleurs.fr/,/x y',
        'cf-turnstile-response': 'jeton-turnstile',
      },
      'plomberie-martin.fr',
      '203.0.113.9',
    );
    expect(request).toEqual({
      host: 'plomberie-martin.fr',
      clientIp: '203.0.113.9',
      name: 'Sophie Lambert',
      phone: '06 45 78 12 90',
      subject: 'Dépannage',
      message: 'Fuite',
      isUrgent: true,
      landingPath: '/',
      referrer: 'https://www.google.com/',
      pagesViewed: ['/', '/mentions-legales'],
      turnstileToken: 'jeton-turnstile',
    });
  });

  it('repère le champ piège rempli par les robots', () => {
    expect(isSpamTrap({ website: 'http://spam.example' })).toBe(true);
    expect(isSpamTrap({ website: '' })).toBe(false);
  });
});

describe('submitLead', () => {
  const respond = (status: number) => vi.fn(async () => new Response(null, { status }));

  it.each([
    [204, { kind: 'sent' }],
    [404, { kind: 'unknown-site' }],
    [429, { kind: 'rejected', reason: 'trop' }],
    [400, { kind: 'rejected', reason: 'erreur' }],
    [403, { kind: 'rejected', reason: 'erreur' }],
    [500, { kind: 'rejected', reason: 'indisponible' }],
  ])('réponse %i de l’API → %o', async (status, outcome) => {
    const request = toLeadRequest({ name: 'x' }, 'a.fr', 'ip');
    expect(await submitLead(request, env, respond(status) as never)).toEqual(outcome);
  });

  it('signale une API injoignable sans lever d’erreur', async () => {
    const failing = vi.fn(async () => {
      throw new Error('ECONNREFUSED');
    });
    expect(await submitLead(toLeadRequest({}, 'a.fr', 'ip'), env, failing as never)).toEqual({
      kind: 'rejected',
      reason: 'indisponible',
    });
  });
});

describe('toEventRequest', () => {
  it('accepte un clic d’appel et refuse le reste', () => {
    expect(toEventRequest({ type: 'CALL_CLICK', path: '/' }, 'a.fr', 'ip', 'UA')).toEqual({
      host: 'a.fr',
      clientIp: 'ip',
      type: 'CALL_CLICK',
      path: '/',
      userAgent: 'UA',
    });
    expect(toEventRequest({ type: 'PAGE_VIEW', path: '/' }, 'a.fr', 'ip', undefined)).toBeNull();
    expect(
      toEventRequest({ type: 'CALL_CLICK', path: 'https://x' }, 'a.fr', 'ip', undefined),
    ).toBeNull();
    expect(toEventRequest('texte', 'a.fr', 'ip', undefined)).toBeNull();
  });
});
