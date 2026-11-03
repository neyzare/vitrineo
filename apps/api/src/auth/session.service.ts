import { Injectable } from '@nestjs/common';
import { type Prisma, PrismaService } from '@weboria/server-prisma';
import { generateOpaqueToken, sha256 } from '@weboria/server-queues';
import { SESSION_DURATION_MS } from './session-cookie';

/** Prolongation de la session au plus une fois par jour (évite une écriture par requête). */
const RENEW_AFTER_MS = 24 * 60 * 60 * 1000;
/** Durée maximale absolue d'une session, prolongations comprises : reconnexion obligatoire ensuite. */
const MAX_SESSION_AGE_MS = 90 * 24 * 60 * 60 * 1000;

export interface ActiveSession {
  sessionId: string;
  user: { id: string; email: string };
  /** Nouvelle date d'expiration quand la session vient d'être prolongée (cookie à renvoyer). */
  renewedUntil: Date | null;
}

type Client = PrismaService | Prisma.TransactionClient;

/**
 * Sessions opaques : le jeton (256 bits) ne vit que dans le cookie, la base ne garde que son
 * SHA-256. Révocation immédiate, sans clé de signature à gérer.
 */
@Injectable()
export class SessionService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    userId: string,
    userAgent: string | undefined,
    client: Client = this.prisma,
  ): Promise<{ token: string; expiresAt: Date }> {
    const token = generateOpaqueToken();
    const expiresAt = new Date(Date.now() + SESSION_DURATION_MS);
    await client.session.create({
      data: {
        userId,
        tokenHash: sha256(token),
        userAgent: userAgent?.slice(0, 255) ?? null,
        expiresAt,
      },
    });
    return { token, expiresAt };
  }

  /** Session valide pour ce jeton, prolongée si besoin ; null sinon. */
  async validate(token: string): Promise<ActiveSession | null> {
    const now = new Date();
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: sha256(token) },
      select: {
        id: true,
        expiresAt: true,
        revokedAt: true,
        lastUsedAt: true,
        createdAt: true,
        user: { select: { id: true, email: true } },
      },
    });
    const hardLimit = session ? session.createdAt.getTime() + MAX_SESSION_AGE_MS : 0;
    if (!session || session.revokedAt || session.expiresAt <= now || hardLimit <= now.getTime()) {
      return null;
    }

    let renewedUntil: Date | null = null;
    if (now.getTime() - session.lastUsedAt.getTime() > RENEW_AFTER_MS) {
      renewedUntil = new Date(Math.min(now.getTime() + SESSION_DURATION_MS, hardLimit));
      await this.prisma.session.update({
        where: { id: session.id },
        data: { lastUsedAt: now, expiresAt: renewedUntil },
      });
    }
    return { sessionId: session.id, user: session.user, renewedUntil };
  }

  /** Révoque la session de ce jeton, si elle existe (déconnexion idempotente). */
  async revokeToken(token: string, client: Client = this.prisma): Promise<void> {
    await client.session.updateMany({
      where: { tokenHash: sha256(token), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /** Révoque toutes les sessions d'un utilisateur (changement de mot de passe, rattachement Google). */
  async revokeAllForUser(userId: string, client: Client = this.prisma): Promise<void> {
    await client.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
