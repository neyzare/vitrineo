import { normalizeCustomHostname } from '@vitrio/shared-types';
import { parse } from 'tldts';

export interface ParsedHostname {
  hostname: string;
  /** Domaine enregistrable (`plomberie-martin.fr` pour `www.plomberie-martin.fr`). */
  registrable: string;
  /** Le nom est le domaine enregistrable lui-même (pas un sous-domaine). */
  apex: boolean;
  /** Extension publique (`fr`, `co.uk`). */
  suffix: string;
}

/**
 * Domaine d'un client, normalisé et contrôlé : suffixe public reconnu (liste ICANN), jamais
 * une adresse de Vitrio (`SITES_BASE_DOMAIN`, ses sous-domaines, `SITES_CNAME_TARGET`).
 * Renvoie la raison du refus (affichable), ou le nom analysé.
 */
export function parseCustomHostname(
  input: string,
  reserved: { baseDomain: string; cnameTarget: string; sandbox?: boolean },
): ParsedHostname | { issue: string } {
  const hostname = normalizeCustomHostname(input);
  if (!hostname) return { issue: 'Nom de domaine invalide (ex. mon-entreprise.fr).' };
  // Bac à sable : noms réservés aux tests (RFC 2606), pour la démonstration locale de Caddy.
  if (reserved.sandbox && hostname.endsWith('.test')) {
    const labels = hostname.split('.');
    const registrable = labels.slice(-2).join('.');
    return { hostname, registrable, apex: registrable === hostname, suffix: 'test' };
  }
  const parsed = parse(hostname, { allowPrivateDomains: false });
  if (!parsed.isIcann || !parsed.domain || !parsed.publicSuffix || parsed.isIp) {
    return { issue: 'Extension de domaine inconnue.' };
  }
  const ours = [reserved.baseDomain, reserved.cnameTarget];
  const vitrioDomain = parse(reserved.baseDomain).domain;
  if (
    ours.some((host) => hostname === host || hostname.endsWith(`.${host}`)) ||
    (vitrioDomain && parsed.domain === vitrioDomain)
  ) {
    return { issue: 'Cette adresse appartient à Vitrio.' };
  }
  return {
    hostname,
    registrable: parsed.domain,
    apex: parsed.domain === hostname,
    suffix: parsed.publicSuffix,
  };
}
