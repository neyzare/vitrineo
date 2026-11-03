import { Injectable, type OnModuleInit } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';

/**
 * Paramètres Argon2id recommandés par l'OWASP (19 Mio, 2 itérations, 1 fil). L'algorithme par
 * défaut de @node-rs/argon2 est déjà Argon2id.
 */
const ARGON2_OPTIONS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

@Injectable()
export class PasswordHasher implements OnModuleInit {
  /** Hash factice calculé au démarrage avec les mêmes paramètres (voir `verifyOrWaste`). */
  private dummyHash = '';

  async onModuleInit(): Promise<void> {
    this.dummyHash = await hash('weboria-dummy-password', ARGON2_OPTIONS);
  }

  hash(password: string): Promise<string> {
    return hash(password, ARGON2_OPTIONS);
  }

  /**
   * Vérifie un mot de passe. Sans hash (compte inconnu, ou compte Google sans mot de passe),
   * calcule quand même une vérification sur le hash factice : le temps de réponse ne révèle
   * pas si le compte existe.
   */
  async verifyOrWaste(passwordHash: string | null | undefined, password: string): Promise<boolean> {
    if (!passwordHash) {
      await verify(this.dummyHash, password).catch(() => false);
      return false;
    }
    return verify(passwordHash, password).catch(() => false);
  }
}
