import { siteFixture } from '../testing/site-fixture';
import { lookupPreview, lookupSite } from './site-api';

const env = {
  production: false,
  hosting: { name: 'h', address: 'a', phone: 'p' },
  internalApiUrl: 'http://api/api',
  internalApiToken: 'jeton',
  trustProxyHops: 0,
};

function fetcher(response: Response | Error) {
  return vi.fn(async () => {
    if (response instanceof Error) throw response;
    return response;
  });
}

describe('lookupSite', () => {
  it('interroge l’API interne avec le jeton et l’hôte normalisé', async () => {
    const site = siteFixture();
    const fetch = fetcher(new Response(JSON.stringify(site), { status: 200 }));
    expect(await lookupSite('plomberie-martin.localhost:4300', env, fetch as never)).toEqual({
      kind: 'found',
      site,
    });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://api/api/internal/sites/by-host?host=plomberie-martin.localhost');
    expect((init.headers as Record<string, string>)['x-internal-token']).toBe('jeton');
  });

  it('signale un site en pause sans son contenu', async () => {
    const body = { suspended: true, siteId: 's1', name: 'Plomberie Martin' };
    const lookup = await lookupSite(
      'martin.fr',
      env,
      fetcher(new Response(JSON.stringify(body), { status: 200 })) as never,
    );
    expect(lookup).toEqual({ kind: 'suspended', name: 'Plomberie Martin' });
  });

  it('distingue un hôte inconnu (404) d’une panne (503 côté serveur)', async () => {
    expect(
      await lookupSite('x.fr', env, fetcher(new Response('', { status: 404 })) as never),
    ).toEqual({
      kind: 'unknown',
    });
    expect(
      (await lookupSite('x.fr', env, fetcher(new Response('', { status: 503 })) as never)).kind,
    ).toBe('unavailable');
    expect((await lookupSite('x.fr', env, fetcher(new Error('ECONNREFUSED')) as never)).kind).toBe(
      'unavailable',
    );
    expect(await lookupSite(undefined, env)).toEqual({ kind: 'unknown' });
    // Host invalide ou démesuré : 404 sans appeler l'API.
    const fetch = fetcher(new Response('', { status: 200 }));
    expect(await lookupSite(`${'a'.repeat(300)}.fr`, env, fetch as never)).toEqual({
      kind: 'unknown',
    });
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('lookupPreview', () => {
  const token = `${'a'.repeat(20)}.${'b'.repeat(43)}`;

  it('demande le brouillon à l’API interne avec le jeton', async () => {
    const site = { ...siteFixture(), preview: true };
    const fetch = fetcher(new Response(JSON.stringify(site), { status: 200 }));
    expect(await lookupPreview(token, env, fetch as never)).toEqual({ kind: 'found', site });
    const [url] = fetch.mock.calls[0] as unknown as [string];
    expect(url).toBe(`http://api/api/internal/sites/preview?token=${token}`);
  });

  it('n’appelle pas l’API pour un jeton mal formé', async () => {
    const fetch = fetcher(new Response('', { status: 200 }));
    expect(await lookupPreview('../by-host?host=x', env, fetch as never)).toEqual({
      kind: 'unknown',
    });
    expect(fetch).not.toHaveBeenCalled();
  });
});
