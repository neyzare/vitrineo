import { createHmac } from 'node:crypto';

/**
 * Empreinte du réseau d'une IP (HMAC, secret `IP_HASH_SECRET`) : clé de compteur éphémère,
 * jamais l'adresse en clair (principe 5). Partagée par les sites et la connexion.
 */
export function ipFingerprint(secret: string, ip: string): string {
  return createHmac('sha256', secret).update(networkOf(ip)).digest('hex').slice(0, 32);
}

/** Réseau d'une IP pour la limitation : IPv4 telle quelle, IPv6 réduite à son préfixe /64. */
export function networkOf(ip: string): string {
  const address = ip.replace(/^::ffff:/i, '').toLowerCase();
  if (!address.includes(':')) return address;
  const [head = '', tail = ''] = address.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = address.includes('::')
    ? [...left, ...Array<string>(8 - left.length - right.length).fill('0'), ...right]
    : left;
  return `${groups
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, ''))
    .join(':')}::/64`;
}
