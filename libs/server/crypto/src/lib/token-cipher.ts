import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;

/**
 * Clé de développement (hors production uniquement) : les jetons OAuth locaux restent
 * lisibles d'un redémarrage à l'autre sans rien configurer.
 */
export const DEV_TOKEN_ENCRYPTION_KEY = Buffer.alloc(KEY_BYTES, 'weboria-dev-token-key').toString(
  'base64',
);

/** Données chiffrées, avec la version de la clé qui a servi (colonne `encryptionKeyVersion`). */
export interface EncryptedToken {
  data: Uint8Array<ArrayBuffer>;
  keyVersion: number;
}

/**
 * Chiffrement des jetons OAuth stockés en base (AES-256-GCM, clé hors base). Trousseau
 * versionné : on chiffre avec la clé courante, on déchiffre avec la version enregistrée,
 * ce qui permet de faire tourner la clé sans tout rechiffrer d'un coup.
 *
 * `context` (ex. `<siteId>:GOOGLE_SEARCH_CONSOLE`) est authentifié avec le chiffré : un jeton
 * recopié sur la ligne d'un autre site ne se déchiffre pas.
 *
 * Format : IV (12 octets) | tag (16 octets) | chiffré.
 */
export class TokenCipher {
  private readonly keys: ReadonlyMap<number, Buffer>;

  constructor(
    private readonly currentVersion: number,
    keys: Readonly<Record<number, string>>,
  ) {
    const entries = Object.entries(keys).map(([version, key]) => {
      const bytes = Buffer.from(key, 'base64');
      if (bytes.length !== KEY_BYTES) {
        throw new Error(`Clé de chiffrement v${version} : 32 octets en base64 attendus.`);
      }
      return [Number(version), bytes] as const;
    });
    this.keys = new Map(entries);
    if (!this.keys.has(currentVersion)) {
      throw new Error(`Clé de chiffrement v${currentVersion} absente du trousseau.`);
    }
  }

  /** Version de la clé utilisée pour chiffrer. */
  get currentKeyVersion(): number {
    return this.currentVersion;
  }

  encrypt(plain: string, context: string): EncryptedToken {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv(ALGORITHM, this.key(this.currentVersion), iv);
    cipher.setAAD(Buffer.from(context, 'utf8'));
    const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    const data = new Uint8Array(IV_BYTES + TAG_BYTES + encrypted.length);
    data.set(iv, 0);
    data.set(cipher.getAuthTag(), IV_BYTES);
    data.set(encrypted, IV_BYTES + TAG_BYTES);
    return { data, keyVersion: this.currentVersion };
  }

  /** Lève une erreur si le chiffré a été altéré, déplacé (autre contexte) ou si la clé manque. */
  decrypt(data: Uint8Array, keyVersion: number, context: string): string {
    const bytes = Buffer.from(data);
    if (bytes.length < IV_BYTES + TAG_BYTES) throw new Error('Jeton chiffré tronqué.');
    const decipher = createDecipheriv(ALGORITHM, this.key(keyVersion), bytes.subarray(0, IV_BYTES));
    decipher.setAAD(Buffer.from(context, 'utf8'));
    decipher.setAuthTag(bytes.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
    return Buffer.concat([
      decipher.update(bytes.subarray(IV_BYTES + TAG_BYTES)),
      decipher.final(),
    ]).toString('utf8');
  }

  private key(version: number): Buffer {
    const key = this.keys.get(version);
    if (!key) throw new Error(`Clé de chiffrement v${version} inconnue.`);
    return key;
  }
}

/**
 * Trousseau lu dans l'environnement : `TOKEN_ENCRYPTION_KEY` (clé courante),
 * `TOKEN_ENCRYPTION_KEY_VERSION` (1 par défaut) et `TOKEN_ENCRYPTION_OLD_KEYS`
 * (`1:<base64>,2:<base64>`, anciennes clés gardées pour déchiffrer).
 */
export function tokenCipherFromEnv(env: {
  TOKEN_ENCRYPTION_KEY: string;
  TOKEN_ENCRYPTION_KEY_VERSION: number;
  TOKEN_ENCRYPTION_OLD_KEYS?: string;
}): TokenCipher {
  const keys: Record<number, string> = {};
  for (const entry of (env.TOKEN_ENCRYPTION_OLD_KEYS ?? '').split(',')) {
    const [version, key] = entry.trim().split(':');
    if (version && key) keys[Number(version)] = key;
  }
  keys[env.TOKEN_ENCRYPTION_KEY_VERSION] = env.TOKEN_ENCRYPTION_KEY;
  return new TokenCipher(env.TOKEN_ENCRYPTION_KEY_VERSION, keys);
}
