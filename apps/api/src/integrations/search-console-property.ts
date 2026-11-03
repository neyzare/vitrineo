/** Propriété Search Console telle que listée par `webmasters/v3/sites`. */
export interface SearchConsoleSite {
  siteUrl: string;
  permissionLevel: string;
}

/**
 * Propriété à suivre pour un site : une propriété de domaine (`sc-domain:exemple.fr`) qui est
 * exactement l'un de ses domaines (ou son apex pour `www.`), sinon une propriété préfixe d'URL (`https://www.exemple.fr/`) sur l'un
 * d'eux, https d'abord. Les propriétés non validées sont ignorées. `hostnames` : domaines actifs
 * du site, le principal en premier.
 */
export function pickSearchConsoleProperty(
  sites: readonly SearchConsoleSite[],
  hostnames: readonly string[],
): string | null {
  const usable = sites.filter((site) => site.permissionLevel !== 'siteUnverifiedUser');
  const hosts = hostnames.map((host) => host.toLowerCase());

  for (const host of hosts) {
    const domain = usable.find((site) => {
      if (!site.siteUrl.startsWith('sc-domain:')) return false;
      const property = site.siteUrl.slice('sc-domain:'.length).toLowerCase();
      // Jamais un domaine parent : `sc-domain:weboria.fr` couvrirait les autres clients.
      return host === property || host === `www.${property}`;
    });
    if (domain) return domain.siteUrl;
  }
  for (const protocol of ['https:', 'http:']) {
    for (const host of hosts) {
      const prefix = usable.find((site) => {
        try {
          const url = new URL(site.siteUrl);
          return url.protocol === protocol && url.hostname.toLowerCase() === host;
        } catch {
          return false;
        }
      });
      if (prefix) return prefix.siteUrl;
    }
  }
  return null;
}
