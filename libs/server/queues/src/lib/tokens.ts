import { createHash, randomBytes } from 'node:crypto';

/** Jeton opaque aléatoire (256 bits), encodé en base64url : cookie de session, lien e-mail. */
export function generateOpaqueToken(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * Empreinte SHA-256 (hex) d'un jeton ou d'un e-mail normalisé. Suffisante pour un jeton de
 * 256 bits (pas besoin d'un hachage lent) ; seule l'empreinte est stockée.
 */
export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/** E-mail normalisé (espaces retirés, minuscules) : forme stockée et comparée partout. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
