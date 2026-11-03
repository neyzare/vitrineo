import { CloudflareCdnPurger } from './cdn-purger';

describe('CloudflareCdnPurger', () => {
  it('purge par lots les seuls hôtes de la zone', async () => {
    const calls: { url: string; body: { hosts: string[] }; auth: string }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push({
        url,
        body: JSON.parse(String(init.body)) as { hosts: string[] },
        auth: String((init.headers as Record<string, string>)['authorization']),
      });
      return new Response(JSON.stringify({ success: true }), { status: 200 });
    }) as typeof fetch;
    const purger = new CloudflareCdnPurger('jeton', 'zone-1', 'weboria.fr', fetchImpl);
    const hosts = Array.from({ length: 31 }, (_, i) => `site-${i}.weboria.fr`);

    await purger.purgeHosts([...hosts, 'plomberie-martin.fr']);

    expect(calls.map((call) => call.body.hosts.length)).toEqual([30, 1]);
    expect(calls[0]?.url).toBe('https://api.cloudflare.com/client/v4/zones/zone-1/purge_cache');
    expect(calls[0]?.auth).toBe('Bearer jeton');
    expect(calls.flatMap((call) => call.body.hosts)).not.toContain('plomberie-martin.fr');
  });

  it('échoue si Cloudflare refuse, pour que la purge soit rejouée', async () => {
    const fetchImpl = (async () =>
      new Response(JSON.stringify({ success: false }), { status: 403 })) as unknown as typeof fetch;
    const purger = new CloudflareCdnPurger('jeton', 'zone-1', 'weboria.fr', fetchImpl);
    await expect(purger.purgeHosts(['a.weboria.fr'])).rejects.toThrow(/HTTP 403/);
  });

  it('ne fait aucun appel pour un domaine client seul', async () => {
    let called = false;
    const fetchImpl = (async () => {
      called = true;
      return new Response('{}');
    }) as unknown as typeof fetch;
    await new CloudflareCdnPurger('j', 'z', 'weboria.fr', fetchImpl).purgeHosts(['client.fr']);
    expect(called).toBe(false);
  });
});
