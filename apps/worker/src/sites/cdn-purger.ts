import { Injectable, Logger } from '@nestjs/common';

/** Purge du cache CDN des pages d'un ou plusieurs hôtes (toutes les URL de chaque hôte). */
export abstract class CdnPurger {
  abstract purgeHosts(hostnames: readonly string[]): Promise<void>;
}

/**
 * Implémentation sans CDN (développement, et tant que le CDN n'est pas branché à l'étape 16) :
 * journalise seulement. Le CDN de production purgera par nom d'hôte (pages, sitemap.xml et
 * robots.txt compris).
 */
@Injectable()
export class LoggingCdnPurger extends CdnPurger {
  private readonly logger = new Logger(LoggingCdnPurger.name);

  async purgeHosts(hostnames: readonly string[]): Promise<void> {
    this.logger.log(`Purge CDN (sans CDN configuré) : ${hostnames.join(', ') || 'aucun hôte'}`);
  }
}
