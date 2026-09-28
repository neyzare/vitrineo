import { randomBytes } from 'node:crypto';

/**
 * UUID version 7 (RFC 9562) : horodatage en millisecondes puis 74 bits aléatoires. Même format
 * que `uuid(7)` de Prisma, pour les identifiants fixés par l'application avant l'écriture.
 */
export function uuidv7(msecs = Date.now()): string {
  const bytes = randomBytes(16);
  const time = BigInt(msecs);
  for (let i = 0; i < 6; i++) bytes[i] = Number((time >> BigInt(8 * (5 - i))) & 0xffn);
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x70;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
