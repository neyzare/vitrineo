import { siteFixture } from '../testing/site-fixture';
import { lookupSite } from './site-api';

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
