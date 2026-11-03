import { createHash } from 'node:crypto';
import { dnsInstructions, SandboxDnsChecker } from './dns';
import { parseCustomHostname } from './hostname';
import { OvhClient } from './ovh-client';
import { OvhRegistrar, ovhPhone } from './ovh-registrar';
import { type DomainRegistrar, type RegistrantContact, SandboxRegistrar } from './registrar';
import { domainCandidates, MAX_SUGGESTIONS } from './suggestions';
import { includedDomainUsed } from './purchase';

const RESERVED = { baseDomain: 'weboria.fr', cnameTarget: 'sites.weboria.fr' };
const INGRESS = { ipv4: '203.0.113.10', ipv6: null, cnameTarget: 'sites.weboria.fr' };

describe('parseCustomHostname', () => {
  it('distingue domaine nu et sous-domaine (suffixes publics)', () => {
    expect(parseCustomHostname('www.plomberie-martin.fr', RESERVED)).toMatchObject({
      hostname: 'plomberie-martin.fr',
      apex: true,
      suffix: 'fr',
    });
    expect(parseCustomHostname('site.martin.co.uk', RESERVED)).toMatchObject({
      registrable: 'martin.co.uk',
      apex: false,
    });
  });

  it('refuse une extension inconnue, un suffixe seul et les adresses de Weboria', () => {
    expect(parseCustomHostname('martin.inconnu', RESERVED)).toEqual({
      issue: 'Extension de domaine inconnue.',
    });
    expect(parseCustomHostname('co.uk', RESERVED)).toHaveProperty('issue');
    for (const host of ['weboria.fr', 'martin.weboria.fr', 'sites.weboria.fr', 'api.weboria.fr']) {
      expect(parseCustomHostname(host, RESERVED)).toEqual({
        issue: 'Cette adresse appartient à Weboria.',
      });
    }
  });
});

describe('domainCandidates', () => {
  it('propose le nom sur chaque extension puis des variantes', () => {
    expect(domainCandidates('Plomberie Martin', ['fr', 'com'], { city: 'Orléans' })).toEqual([
      'plomberie-martin.fr',
      'plomberie-martin.com',
      'martin-plomberie.fr',
      'plomberie-martin-orleans.fr',
      'plomberiemartin.fr',
    ]);
  });

  it('met un nom complet saisi en tête, sans doublon, borné', () => {
    expect(domainCandidates('martin.net', ['fr', 'com'])).toEqual([
      'martin.net',
      'martin.fr',
      'martin.com',
    ]);
    expect(
      domainCandidates('a b c d', ['fr', 'com', 'net', 'eu', 'org', 'io', 'bzh', 'paris', 'be'])
        .length,
    ).toBeLessThanOrEqual(MAX_SUGGESTIONS);
    expect(domainCandidates('!', ['fr'])).toEqual([]);
  });
});

describe('dnsInstructions', () => {
  it('domaine nu : TXT de propriété, A, et www en CNAME', () => {
    expect(dnsInstructions('martin.fr', true, 'jeton', INGRESS)).toEqual([
      {
        type: 'TXT',
        name: '_weboria.martin.fr',
        value: 'weboria-verification=jeton',
        purpose: 'ownership',
      },
      { type: 'A', name: 'martin.fr', value: '203.0.113.10', purpose: 'routing' },
      { type: 'CNAME', name: 'www.martin.fr', value: 'sites.weboria.fr', purpose: 'routing' },
    ]);
  });

  it('sous-domaine : TXT et CNAME', () => {
    expect(dnsInstructions('site.martin.fr', false, 't', INGRESS).map((r) => r.type)).toEqual([
      'TXT',
      'CNAME',
    ]);
  });
});

describe('bac à sable', () => {
  it('prix par extension, noms pris, commande immédiate', async () => {
    const registrar: DomainRegistrar = new SandboxRegistrar();
    await expect(registrar.check('plomberie-martin.fr')).resolves.toEqual({
      hostname: 'plomberie-martin.fr',
      available: true,
      priceCents: 699,
    });
    await expect(registrar.check('plombier-orleans.fr')).resolves.toMatchObject({
      available: false,
    });
    await expect(registrar.check('martin.inconnu')).resolves.toMatchObject({ available: false });
    const cart = await registrar.createCart('plomberie-martin.com', {} as RegistrantContact);
    expect(cart.priceCents).toBe(1099);
    const { orderId } = await registrar.checkout(cart.cartId);
    await expect(registrar.orderState(orderId)).resolves.toBe('delivered');
  });

  it('DNS : seuls les .test et les domaines achetés sont configurés', async () => {
    const dns = new SandboxDnsChecker();
    await expect(dns.check({ hostname: 'demo.test', apex: true, token: 't' })).resolves.toEqual({
      ok: true,
      issue: null,
    });
    await expect(dns.check({ hostname: 'martin.fr', apex: true, token: null })).resolves.toEqual(
      expect.objectContaining({ ok: true }),
    );
    await expect(dns.check({ hostname: 'martin.fr', apex: true, token: 't' })).resolves.toEqual(
      expect.objectContaining({ ok: false }),
    );
  });
});

describe('OVHcloud', () => {
  function fakeFetch(routes: Record<string, unknown>) {
    const calls: { url: string; init?: RequestInit }[] = [];
    const impl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const href = String(url);
      calls.push({ url: href, init });
      if (href.endsWith('/auth/time')) return new Response(String(Math.round(Date.now() / 1000)));
      const key = `${init?.method ?? 'GET'} ${href.replace('https://eu.api.ovh.com/1.0', '')}`;
      if (!(key in routes)) return new Response('{"message":"absent"}', { status: 404 });
      return new Response(JSON.stringify(routes[key]));
    });
    const client = new OvhClient(
      { endpoint: 'ovh-eu', appKey: 'ak', appSecret: 'as', consumerKey: 'ck' },
      1000,
      impl as unknown as typeof fetch,
    );
    return { client, calls };
  }

  it('signe chaque requête ($1$ + SHA-1)', async () => {
    const { client, calls } = fakeFetch({ 'GET /me': { ok: true } });
    await client.get('/me');
    const request = calls.find((call) => call.url.endsWith('/me'));
    const headers = request?.init?.headers as Record<string, string>;
    const expected = createHash('sha1')
      .update(
        ['as', 'ck', 'GET', 'https://eu.api.ovh.com/1.0/me', '', headers['X-Ovh-Timestamp']].join(
          '+',
        ),
      )
      .digest('hex');
    expect(headers['X-Ovh-Signature']).toBe(`$1$${expected}`);
    expect(headers['X-Ovh-Application']).toBe('ak');
  });

  it('lit disponibilité et prix HT de création, et le statut d’une commande', async () => {
    const { client } = fakeFetch({
      'POST /order/cart': { cartId: 'c1' },
      'GET /order/cart/c1/domain?domain=martin.fr': [
        { action: 'transfer', orderable: true, prices: [] },
        {
          action: 'create',
          orderable: true,
          pricingMode: 'create-default',
          prices: [
            { label: 'PRICE', price: { value: 6.99 } },
            { label: 'TOTAL', price: { value: 8.39 } },
          ],
        },
      ],
      'GET /order/cart/c1/domain?domain=pris.fr': [
        { action: 'create', orderable: false, prices: [] },
      ],
      'GET /me/order/42/status': 'delivered',
      'GET /me/order/43/status': 'notPaid',
      'GET /me/order/44/status': 'checking',
    });
    const registrar = new OvhRegistrar(client);
    await expect(registrar.check('martin.fr')).resolves.toEqual({
      hostname: 'martin.fr',
      available: true,
      priceCents: 699,
    });
    await expect(registrar.check('pris.fr')).resolves.toMatchObject({ available: false });
    await expect(registrar.orderState('42')).resolves.toBe('delivered');
    await expect(registrar.orderState('43')).resolves.toBe('blocked');
    await expect(registrar.orderState('44')).resolves.toBe('pending');
    await expect(registrar.owns('martin.fr')).resolves.toBe(false);
  });

  it('formate le téléphone du titulaire', () => {
    expect(ovhPhone('06 12 34 56 78')).toBe('+33.612345678');
    expect(ovhPhone('+33 6 12 34 56 78')).toBe('+33.612345678');
  });
});

describe('droit au domaine inclus', () => {
  const db = (held: number, last: Date | null) =>
    ({
      domain: { count: async () => held },
      site: { findUnique: async () => ({ includedDomainRegisteredAt: last }) },
    }) as unknown as Parameters<typeof includedDomainUsed>[0];
  const now = new Date('2026-10-11T12:00:00Z');
  const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);

  it('un domaine inclus par période de 12 mois, même transféré ou retiré du site', async () => {
    expect(await includedDomainUsed(db(1, null), 'site', now)).toBe(true);
    expect(await includedDomainUsed(db(0, daysAgo(30)), 'site', now)).toBe(true);
    expect(await includedDomainUsed(db(0, daysAgo(366)), 'site', now)).toBe(false);
    expect(await includedDomainUsed(db(0, null), 'site', now)).toBe(false);
  });
});
