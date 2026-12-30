/** Nouveau secret du second facteur de l'administration : `pnpm admin:totp`. */
import { randomBytes } from 'node:crypto';
import { base32Encode } from '../../apps/api/src/admin/totp';

const secret = base32Encode(randomBytes(20));
console.log(`ADMIN_TOTP_SECRET=${secret}`);
console.log('\nÀ ajouter dans votre application d’authentification (clé de configuration) :');
console.log(`otpauth://totp/Administration?secret=${secret}&issuer=Administration`);
