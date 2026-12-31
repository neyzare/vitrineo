import { Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '@vitrio/server-prisma';
import { generateOpaqueToken, normalizeEmail } from '@vitrio/server-queues';
import { CodeChallengeMethod, OAuth2Client } from 'google-auth-library';
import type { ApiEnv } from '../config/env';
import type { IssuedSession } from './auth.service';
import { SessionService } from './session.service';

/** Contenu du cookie court de l'aller-retour OAuth. */
export interface OAuthFlow {
  state: string;
  nonce: string;
  codeVerifier: string;
  /** Page du dashboard à rejoindre ensuite, revérifiée au retour (`dashboardUrl`). */
  redirect?: string;
}

/** Au-delà, la page demandée est ignorée : le cookie OAuth est limité à 4 Ko. */
const MAX_REDIRECT_LENGTH = 1024;

/**
 * URL du dashboard pour la page demandée. Tout ce qui sort de son origine (`//pirate.example`,
 * URL absolue) ramène à l'accueil : pas de redirection ouverte.
 */
export function dashboardUrl(appUrl: string, redirect?: unknown): string {
  if (typeof redirect !== 'string' || !redirect.startsWith('/')) return appUrl;
  if (redirect.length > MAX_REDIRECT_LENGTH || !URL.canParse(redirect, appUrl)) return appUrl;
  const url = new URL(redirect, appUrl);
  return url.origin === new URL(appUrl).origin ? url.href : appUrl;
}

/**
 * « Continuer avec Google » (OpenID Connect, sans Passport) : state contre la CSRF de
 * connexion, nonce contre le rejeu de l'id_token, PKCE contre l'interception du code.
 */
@Injectable()
export class GoogleAuthService {
  private readonly client: OAuth2Client | null;
  private readonly clientId: string | undefined;

  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
    config: ConfigService<ApiEnv, true>,
  ) {
    this.clientId = config.get('GOOGLE_OAUTH_CLIENT_ID', { infer: true });
    const secret = config.get('GOOGLE_OAUTH_CLIENT_SECRET', { infer: true });
    const redirectUri = config.get('GOOGLE_AUTH_REDIRECT_URI', { infer: true });
    this.client =
      this.clientId && secret && redirectUri
        ? new OAuth2Client({ clientId: this.clientId, clientSecret: secret, redirectUri })
        : null;
  }

  get enabled(): boolean {
    return this.client !== null;
  }

  /** URL de Google et secrets de l'aller-retour, à garder dans le cookie OAuth. */
  async start(): Promise<{ url: string; flow: OAuthFlow }> {
    const client = this.requireClient();
    const { codeVerifier, codeChallenge } = await client.generateCodeVerifierAsync();
    const flow: OAuthFlow = {
      state: generateOpaqueToken(),
      nonce: generateOpaqueToken(),
      codeVerifier,
    };
    const url = client.generateAuthUrl({
      scope: ['openid', 'email', 'profile'],
      state: flow.state,
      nonce: flow.nonce,
      code_challenge: codeChallenge,
      code_challenge_method: CodeChallengeMethod.S256,
      prompt: 'select_account',
    });
    return { url, flow };
  }

  /**
   * Retour de Google : vérifie state, échange le code (PKCE), vérifie l'id_token (signature,
   * `aud`, `iss`, expiration par la bibliothèque ; `nonce` et `email_verified` ici), puis
   * rattache ou crée le compte et ouvre une session.
   */
  async finish(
    params: { code?: string; state?: string },
    flow: OAuthFlow | null,
    userAgent?: string,
    previousToken?: string,
  ): Promise<IssuedSession> {
    const client = this.requireClient();
    if (!flow || !params.code || !params.state || params.state !== flow.state) {
      throw new UnauthorizedException('Connexion Google invalide.');
    }

    const { tokens } = await client.getToken({
      code: params.code,
      codeVerifier: flow.codeVerifier,
    });
    if (!tokens.id_token) throw new UnauthorizedException('Connexion Google invalide.');
    const ticket = await client.verifyIdToken({
      idToken: tokens.id_token,
      audience: this.clientId,
    });
    const payload = ticket.getPayload();
    if (
      !payload?.sub ||
      !payload.email ||
      payload.email_verified !== true ||
      payload.nonce !== flow.nonce
    ) {
      throw new UnauthorizedException('Connexion Google invalide.');
    }

    const userId = await this.linkOrCreate({
      googleId: payload.sub,
      email: normalizeEmail(payload.email),
      firstName: payload.given_name ?? '',
      lastName: payload.family_name ?? '',
    });
    if (previousToken) await this.sessions.revokeToken(previousToken);
    return this.sessions.create(userId, userAgent);
  }

  /**
   * Rattachement : par `googleId` d'abord ; sinon par e-mail. Si le compte trouvé par e-mail
   * n'a jamais prouvé la possession de l'adresse, son mot de passe et ses sessions sont
   * supprimés : quelqu'un qui aurait créé le compte à l'avance avec l'e-mail d'autrui perd
   * tout accès. Un compte déjà lié à un autre compte Google n'est jamais rattaché.
   */
  private async linkOrCreate(profile: {
    googleId: string;
    email: string;
    firstName: string;
    lastName: string;
  }): Promise<string> {
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const byGoogle = await tx.user.findUnique({
        where: { googleId: profile.googleId },
        select: { id: true },
      });
      if (byGoogle) return byGoogle.id;

      const byEmail = await tx.user.findUnique({
        where: { email: profile.email },
        select: { id: true, googleId: true, emailVerifiedAt: true },
      });
      if (byEmail) {
        if (byEmail.googleId) {
          throw new UnauthorizedException('Ce compte est déjà lié à un autre compte Google.');
        }
        const unverified = byEmail.emailVerifiedAt === null;
        await tx.user.update({
          where: { id: byEmail.id },
          data: {
            googleId: profile.googleId,
            emailVerifiedAt: byEmail.emailVerifiedAt ?? now,
            ...(unverified ? { passwordHash: null } : {}),
          },
        });
        if (unverified) await this.sessions.revokeAllForUser(byEmail.id, tx);
        return byEmail.id;
      }

      const created = await tx.user.create({
        data: {
          email: profile.email,
          googleId: profile.googleId,
          firstName: profile.firstName,
          lastName: profile.lastName,
          emailVerifiedAt: now,
        },
        select: { id: true },
      });
      return created.id;
    });
  }

  private requireClient(): OAuth2Client {
    if (!this.client) throw new NotFoundException();
    return this.client;
  }
}
