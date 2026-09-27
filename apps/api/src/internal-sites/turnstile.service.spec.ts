import { ForbiddenException } from '@nestjs/common';
import { TurnstileService } from './turnstile.service';

function service(secret: string | undefined, success: boolean | Error = true) {
  const turnstile = new TurnstileService({ get: () => secret } as never);
  const fetcher = vi.fn(async () => {
    if (success instanceof Error) throw success;
    return new Response(JSON.stringify({ success, hostname: 'plomberie-martin.fr' }));
  });
  turnstile.fetcher = fetcher as never;
  return { turnstile, fetcher };
}

describe('TurnstileService', () => {
  it('ne vérifie rien sans clé secrète (hors production)', async () => {
    const { turnstile, fetcher } = service(undefined);
    await expect(
      turnstile.verify(undefined, '203.0.113.1', 'plomberie-martin.fr'),
    ).resolves.toBeUndefined();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('accepte un jeton validé par Cloudflare, avec l’IP du visiteur', async () => {
    const { turnstile, fetcher } = service('secret');
    await turnstile.verify('jeton', '203.0.113.1', 'plomberie-martin.fr:443');
    const body = (fetcher.mock.calls[0] as unknown as [string, RequestInit])[1]
      .body as URLSearchParams;
    expect(body.get('remoteip')).toBe('203.0.113.1');
    expect(body.get('response')).toBe('jeton');
  });

  it('refuse un jeton obtenu sur un autre site', async () => {
    await expect(
      service('secret').turnstile.verify('jeton', 'ip', 'autre-site.fr'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('refuse un jeton absent, invalide, ou une vérification impossible', async () => {
    await expect(
      service('secret').turnstile.verify(undefined, 'ip', 'plomberie-martin.fr'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service('secret', false).turnstile.verify('jeton', 'ip', 'plomberie-martin.fr'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service('secret', new Error('réseau')).turnstile.verify('jeton', 'ip', 'plomberie-martin.fr'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
