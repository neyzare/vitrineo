import { createHash } from 'node:crypto';

const ENDPOINTS = {
  'ovh-eu': 'https://eu.api.ovh.com/1.0',
  'ovh-ca': 'https://ca.api.ovh.com/1.0',
} as const;

export interface OvhCredentials {
  endpoint: keyof typeof ENDPOINTS;
  appKey: string;
  appSecret: string;
  consumerKey: string;
}

/** Erreur renvoyée par l'API OVHcloud (statut HTTP et message d'OVH). */
export class OvhError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(`OVH ${status} : ${message}`);
    this.name = 'OvhError';
  }
}

/**
 * Client minimal de l'API OVHcloud : requêtes signées (`$1$` + SHA-1 du secret, de la clé
 * consommateur, de la méthode, de l'URL, du corps et de l'horodatage), horloge recalée sur
 * celle d'OVH (`/auth/time`), délai de réponse borné.
 */
export class OvhClient {
  private readonly baseUrl: string;
  /** Décalage entre l'horloge d'OVH et la nôtre, en secondes (lu une fois). */
  private timeDelta: Promise<number> | null = null;

  constructor(
    private readonly credentials: OvhCredentials,
    private readonly timeoutMs = 10_000,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    this.baseUrl = ENDPOINTS[credentials.endpoint];
  }

  get<T>(path: string, timeoutMs?: number): Promise<T> {
    return this.request<T>('GET', path, undefined, timeoutMs);
  }

  post<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>('POST', path, body ?? {});
  }

  put<T>(path: string, body: unknown): Promise<T> {
    return this.request<T>('PUT', path, body);
  }

  delete<T>(path: string): Promise<T> {
    return this.request<T>('DELETE', path);
  }

  async request<T>(
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    body?: unknown,
    timeoutMs = this.timeoutMs,
  ): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    const payload = body === undefined ? '' : JSON.stringify(body);
    const timestamp = String(Math.round(Date.now() / 1000) + (await this.delta()));
    const { appKey, appSecret, consumerKey } = this.credentials;
    const signature = `$1$${createHash('sha1')
      .update([appSecret, consumerKey, method, url, payload, timestamp].join('+'))
      .digest('hex')}`;
    const response = await this.fetchImpl(url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'X-Ovh-Application': appKey,
        'X-Ovh-Consumer': consumerKey,
        'X-Ovh-Timestamp': timestamp,
        'X-Ovh-Signature': signature,
      },
      body: payload || undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await response.text();
    if (!response.ok) {
      let message = text.slice(0, 300);
      try {
        message = (JSON.parse(text) as { message?: string }).message ?? message;
      } catch {
        // Réponse non JSON : texte brut, tronqué.
      }
      throw new OvhError(response.status, message);
    }
    return (text ? JSON.parse(text) : null) as T;
  }

  private delta(): Promise<number> {
    this.timeDelta ??= this.fetchImpl(`${this.baseUrl}/auth/time`, {
      signal: AbortSignal.timeout(this.timeoutMs),
    })
      .then(async (response) => {
        const time = Number(await response.text());
        if (!response.ok || !Number.isFinite(time)) throw new OvhError(response.status, 'heure');
        return time - Math.round(Date.now() / 1000);
      })
      .catch((error: unknown) => {
        this.timeDelta = null;
        throw error;
      });
    return this.timeDelta;
  }
}
