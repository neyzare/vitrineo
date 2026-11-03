import { randomBytes } from 'node:crypto';
import { Resolver } from 'node:dns/promises';
import type { DnsRecord } from '@weboria/shared-types';
import type { Ingress } from './env';

/** Nom de l'enregistrement TXT qui prouve la propriété d'un domaine relié. */
export function ownershipRecordName(hostname: string): string {
  return `_weboria.${hostname}`;
}

export function ownershipRecordValue(token: string): string {
  return `weboria-verification=${token}`;
}

/** Jeton de preuve de propriété (TXT), propre à chaque demande de connexion. */
export function newVerificationToken(): string {
  return randomBytes(16).toString('hex');
}

/**
 * Enregistrements à créer chez le registrar du client : TXT de propriété, puis A/AAAA pour un
 * domaine nu (et CNAME `www`, redirigé vers le domaine nu par le proxy), ou CNAME pour un
 * sous-domaine (`site.mon-entreprise.fr`).
 */
export function dnsInstructions(
  hostname: string,
  apex: boolean,
  token: string,
  ingress: Ingress,
): DnsRecord[] {
  const records: DnsRecord[] = [
    {
      type: 'TXT',
      name: ownershipRecordName(hostname),
      value: ownershipRecordValue(token),
      purpose: 'ownership',
    },
  ];
  if (!apex) {
    records.push({ type: 'CNAME', name: hostname, value: ingress.cnameTarget, purpose: 'routing' });
    return records;
  }
  records.push({ type: 'A', name: hostname, value: ingress.ipv4, purpose: 'routing' });
  if (ingress.ipv6) {
    records.push({ type: 'AAAA', name: hostname, value: ingress.ipv6, purpose: 'routing' });
  }
  records.push({
    type: 'CNAME',
    name: `www.${hostname}`,
    value: ingress.cnameTarget,
    purpose: 'routing',
  });
  return records;
}

export interface DnsCheckRequest {
  hostname: string;
  apex: boolean;
  /** `null` : domaine acheté par Weboria (zone à nous, pas de preuve de propriété). */
  token: string | null;
}

export interface DnsCheckResult {
  /** Propriété prouvée (TXT) et domaine qui pointe vers le proxy des sites. */
  ok: boolean;
  /** Ce qui manque, affichable à l'artisan. */
  issue: string | null;
}

export interface DnsChecker {
  check(request: DnsCheckRequest): Promise<DnsCheckResult>;
}

/** Codes d'erreur de `node:dns` qui signifient « aucun enregistrement ». */
const NO_RECORD = new Set(['ENODATA', 'ENOTFOUND', 'ENONAME']);

/**
 * Vérification réelle, sur des résolveurs publics (1.1.1.1, 8.8.8.8) : pas de cache local, et
 * le même regard que Let's Encrypt. Un domaine derrière un proxy (Cloudflare en orange, ALIAS
 * vers autre chose) ne pointe pas vers nous : la raison le dit.
 */
export class PublicDnsChecker implements DnsChecker {
  private readonly resolver: Resolver;

  constructor(
    private readonly ingress: Ingress,
    servers = ['1.1.1.1', '8.8.8.8'],
  ) {
    this.resolver = new Resolver({ timeout: 3000, tries: 2 });
    this.resolver.setServers(servers);
  }

  async check({ hostname, apex, token }: DnsCheckRequest): Promise<DnsCheckResult> {
    if (token) {
      const txt = await this.lookup(() => this.resolver.resolveTxt(ownershipRecordName(hostname)));
      if (txt === 'error') return { ok: false, issue: 'DNS injoignables, nouvel essai bientôt.' };
      if (!txt.some((chunks) => chunks.join('') === ownershipRecordValue(token))) {
        return {
          ok: false,
          issue: `Enregistrement TXT ${ownershipRecordName(hostname)} introuvable ou différent.`,
        };
      }
    }
    const ipv4 = await this.lookup(() => this.resolver.resolve4(hostname));
    if (ipv4 === 'error') return { ok: false, issue: 'DNS injoignables, nouvel essai bientôt.' };
    if (!ipv4.includes(this.ingress.ipv4)) {
      return {
        ok: false,
        issue: ipv4.length
          ? `${hostname} pointe vers ${ipv4.join(', ')} et non vers Weboria (proxy ou ancien hébergeur ?).`
          : `${hostname} ne pointe nulle part : ajoutez l'enregistrement ${apex ? 'A' : 'CNAME'}.`,
      };
    }
    const ipv6 = await this.lookup(() => this.resolver.resolve6(hostname));
    // Un AAAA vers un autre serveur casse le site pour une partie des visiteurs.
    if (ipv6 !== 'error' && ipv6.some((address) => address !== this.ingress.ipv6)) {
      return {
        ok: false,
        issue: `Supprimez l'enregistrement AAAA de ${hostname} (${ipv6.join(', ')}).`,
      };
    }
    return { ok: true, issue: null };
  }

  private async lookup<T>(query: () => Promise<T[]>): Promise<T[] | 'error'> {
    try {
      return await query();
    } catch (error) {
      if (NO_RECORD.has((error as { code?: string }).code ?? '')) return [];
      return 'error';
    }
  }
}

/**
 * Vérification simulée (bac à sable) : les noms réservés aux tests (`.test`, RFC 2606) et les
 * domaines achetés en bac à sable sont considérés comme bien configurés, les autres jamais.
 * Sert à la démonstration locale de Caddy sans vrai domaine.
 */
export class SandboxDnsChecker implements DnsChecker {
  async check({ hostname, token }: DnsCheckRequest): Promise<DnsCheckResult> {
    if (!token || hostname.endsWith('.test')) return { ok: true, issue: null };
    return {
      ok: false,
      issue: 'Bac à sable : seuls les domaines en .test sont vérifiés (aucune requête DNS).',
    };
  }
}
