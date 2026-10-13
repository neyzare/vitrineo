import {
  cityFromHeader,
  clientIpOf,
  MAX_IN_FLIGHT,
  submitCollect,
  toCollectRequest,
} from './collect';

const context = { host: 'a.fr', clientIp: '203.0.113.9', userAgent: 'UA' };

describe('toCollectRequest', () => {
  it('traduit une page vue du script (codes courts), avec le contexte serveur', () => {
    expect(
      toCollectRequest({ t: 'V', p: '/', r: 'https://www.google.com/', e: 1 }, context),
    ).toEqual({
      host: 'a.fr',
      clientIp: '203.0.113.9',
      type: 'PAGE_VIEW',
      path: '/',
      referrer: 'https://www.google.com/',
      entry: true,
      userAgent: 'UA',
    });
  });

  it('accepte l’ancien format des clics', () => {
    expect(toCollectRequest({ type: 'CALL_CLICK', path: '/', referrer: '' }, context)).toEqual({
      host: 'a.fr',
      clientIp: '203.0.113.9',
      type: 'CALL_CLICK',
      path: '/',
      userAgent: 'UA',
    });
  });

  it('mesure avancée : identifiants valides seulement, jamais sur un choix du bandeau', () => {
    const ids = { u: 'abcdefghij0123456', k: 'klmnopqrst0123456' };
    expect(toCollectRequest({ t: 'V', p: '/', e: 1, n: 1, ...ids }, context)?.tracking).toEqual({
      visitorId: ids.u,
      sessionId: ids.k,
      newVisitor: true,
    });
    expect(
      toCollectRequest({ t: 'V', p: '/', u: 'X<script>', k: ids.k }, context),
    ).not.toHaveProperty('tracking');
    expect(toCollectRequest({ t: 'A', p: '/', ...ids }, context)).toMatchObject({
      type: 'CONSENT_ACCEPT',
    });
    expect(toCollectRequest({ t: 'A', p: '/', ...ids }, context)).not.toHaveProperty('tracking');
  });

  it('campagne : page d’entrée seulement, nettoyée', () => {
    const c = [' Facebook ', 'cpc', 'Soldes\u0000Hiver'];
    expect(toCollectRequest({ t: 'V', p: '/', e: 1, c }, context)).toMatchObject({
      utmSource: 'facebook',
      utmMedium: 'cpc',
      utmCampaign: 'soldeshiver',
    });
    expect(toCollectRequest({ t: 'V', p: '/', c }, context)).not.toHaveProperty('utmSource');
  });

  it('borne le temps passé et refuse un temps absurde', () => {
    expect(toCollectRequest({ t: 'E', p: '/', s: 99_999 }, context)?.seconds).toBe(1800);
    expect(toCollectRequest({ t: 'E', p: '/', s: 0 }, context)).toBeNull();
    expect(toCollectRequest({ t: 'E', p: '/', s: 'abc' }, context)).toBeNull();
  });

  it('ignore les champs que le navigateur n’a pas à fournir', () => {
    const request = toCollectRequest(
      { t: 'V', p: '/', host: 'autre.fr', clientIp: '1.1.1.1', city: 'Paris', e: 1, s: 5 },
      context,
    );
    expect(request).toMatchObject({ host: 'a.fr', clientIp: '203.0.113.9' });
    expect(request).not.toHaveProperty('city');
    expect(request).not.toHaveProperty('seconds');
  });

  it('refuse un type inconnu, un chemin invalide ou un corps qui n’est pas un objet', () => {
    expect(toCollectRequest({ t: 'X', p: '/' }, context)).toBeNull();
    expect(toCollectRequest({ t: 'FORM_SUBMIT', p: '/' }, context)).toBeNull();
    expect(toCollectRequest({ t: 'V', p: 'https://x.fr/' }, context)).toBeNull();
    expect(toCollectRequest({ t: 'V', p: `/${'a'.repeat(300)}` }, context)).toBeNull();
    expect(toCollectRequest('texte', context)).toBeNull();
  });

  it('n’accepte le drapeau d’entrée que sur une page vue', () => {
    expect(toCollectRequest({ t: 'C', p: '/', e: 1 }, context)).not.toHaveProperty('entry');
  });
});

describe('clientIpOf', () => {
  it('prend l’IP de la connexion sans proxy de confiance', () => {
    expect(clientIpOf('1.2.3.4', '10.0.0.1', 0)).toBe('10.0.0.1');
  });

  it('prend l’entrée ajoutée par le proxy de confiance, pas celles du client', () => {
    // Le client a inventé 6.6.6.6 ; le CDN a ajouté l'IP réelle 203.0.113.9.
    expect(clientIpOf('6.6.6.6, 203.0.113.9', '10.0.0.1', 1)).toBe('203.0.113.9');
    expect(clientIpOf('6.6.6.6, 203.0.113.9, 10.0.0.2', '10.0.0.1', 2)).toBe('203.0.113.9');
    expect(clientIpOf(undefined, '10.0.0.1', 2)).toBe('10.0.0.1');
  });
});

describe('cityFromHeader', () => {
  it('redécode l’UTF-8 lu en latin-1 et borne la valeur', () => {
    const latin1 = Buffer.from('Orléans', 'utf8').toString('latin1');
    expect(cityFromHeader(latin1)).toBe('Orléans');
    expect(cityFromHeader('Olivet')).toBe('Olivet');
    expect(cityFromHeader('x'.repeat(200))).toBeUndefined();
    expect(cityFromHeader(undefined)).toBeUndefined();
  });
});

describe('submitCollect', () => {
  it('abandonne au-delà des relais en cours autorisés', async () => {
    const env = {
      production: false,
      hosting: { name: 'h', address: 'a', phone: 'p' },
      internalApiUrl: 'http://api/api',
      internalApiToken: 'jeton',
      trustProxyHops: 0,
    };
    let release: () => void = () => undefined;
    const pending = new Promise<Response>((resolve) => {
      release = () => resolve(new Response(null, { status: 204 }));
    });
    const fetcher = vi.fn().mockReturnValue(pending);
    const request = { ...context, type: 'PAGE_VIEW' as const, path: '/' };
    const calls = Array.from({ length: MAX_IN_FLIGHT + 5 }, () =>
      submitCollect(request, env, fetcher),
    );
    expect(fetcher).toHaveBeenCalledTimes(MAX_IN_FLIGHT);
    release();
    await Promise.all(calls);
  });

  it('relaie vers l’API interne avec le jeton et ignore les erreurs', async () => {
    const env = {
      production: false,
      hosting: { name: 'h', address: 'a', phone: 'p' },
      internalApiUrl: 'http://api/api',
      internalApiToken: 'jeton',
      trustProxyHops: 0,
    };
    const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    await submitCollect({ ...context, type: 'PAGE_VIEW', path: '/' }, env, fetcher);
    expect(fetcher).toHaveBeenCalledWith(
      'http://api/api/internal/sites/collect',
      expect.objectContaining({ method: 'POST' }),
    );
    await expect(
      submitCollect(
        { ...context, type: 'PAGE_VIEW', path: '/' },
        env,
        vi.fn().mockRejectedValue(new Error('panne')),
      ),
    ).resolves.toBeUndefined();
  });
});
