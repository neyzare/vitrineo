import { Injectable, Logger } from '@nestjs/common';

/** Purge du cache CDN des pages d'un ou plusieurs hôtes (toutes les URL de chaque hôte). */
export abstract class CdnPurger {
  abstract purgeHosts(hostnames: readonly string[]): Promise<void>;
}

/**
 * Sans CDN (développement, préproduction par défaut) : journalise seulement. Les domaines des
 * clients ne passent jamais par le CDN (docs/architecture/domaines.md) : seul Redis les cache.
 */
@Injectable()
export class LoggingCdnPurger extends CdnPurger {
  private readonly logger = new Logger(LoggingCdnPurger.name);

  async purgeHosts(hostnames: readonly string[]): Promise<void> {
    this.logger.log(`Purge CDN (sans CDN configuré) : ${hostnames.join(', ') || 'aucun hôte'}`);
  }
}

/** Hôtes purgés par appel (limite de l'API Cloudflare pour une purge par nom d'hôte). */
const CLOUDFLARE_HOSTS_PER_CALL = 30;

/**
 * Cloudflare devant `*.<domaine>` (sous-domaines des sites) : purge par nom d'hôte. Un échec
 * lève une erreur : le job `purge-cache` est rejoué, et l'outbox `cachePurgePendingSince`
 * reprend une purge perdue.
 */
export class CloudflareCdnPurger extends CdnPurger {
  private readonly logger = new Logger(CloudflareCdnPurger.name);

  constructor(
    private readonly apiToken: string,
    private readonly zoneId: string,
    /** Seuls les hôtes de la zone sont derrière le CDN (`<slug>.weboria.fr`). */
    private readonly zoneDomain: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    super();
  }

  async purgeHosts(hostnames: readonly string[]): Promise<void> {
    const hosts = hostnames.filter(
      (host) => host === this.zoneDomain || host.endsWith(`.${this.zoneDomain}`),
    );
    for (let i = 0; i < hosts.length; i += CLOUDFLARE_HOSTS_PER_CALL) {
      const batch = hosts.slice(i, i + CLOUDFLARE_HOSTS_PER_CALL);
      const response = await this.fetchImpl(
        `https://api.cloudflare.com/client/v4/zones/${this.zoneId}/purge_cache`,
        {
          method: 'POST',
          headers: {
            authorization: `Bearer ${this.apiToken}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify({ hosts: batch }),
          signal: AbortSignal.timeout(10_000),
        },
      );
      const result = (await response.json().catch(() => null)) as { success?: boolean } | null;
      if (!response.ok || !result?.success) {
        throw new Error(
          `Purge Cloudflare refusée (HTTP ${response.status}) pour ${batch.join(', ')}`,
        );
      }
    }
    if (hosts.length) this.logger.log(`Purge CDN : ${hosts.join(', ')}`);
  }
}
