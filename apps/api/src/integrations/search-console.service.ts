import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '@weboria/server-prisma';
import { type TokenCipher, tokenCipherFromEnv } from '@weboria/server-crypto';
import {
  generateOpaqueToken,
  GOOGLE_SYNC_JOBS,
  QUEUES,
  type SearchConsoleSyncJob,
  searchConsoleSyncOptions,
} from '@weboria/server-queues';
import { INTEGRATION_ERRORS, isServableDomain, parisDay } from '@weboria/shared-types';
import type { Queue } from 'bullmq';
import { CodeChallengeMethod, OAuth2Client } from 'google-auth-library';
import type Redis from 'ioredis';
import { REDIS } from '../common/redis.module';
import type { ApiEnv } from '../config/env';
import { pickSearchConsoleProperty, type SearchConsoleSite } from './search-console-property';

/** Lecture seule des statistiques de recherche, et l'e-mail du compte (affiché au client). */
const SCOPES = ['https://www.googleapis.com/auth/webmasters.readonly', 'email'];
const STATE_TTL_SECONDS = 10 * 60;
const PROVIDER = 'GOOGLE_SEARCH_CONSOLE' as const;

/** Aller-retour OAuth gardé dans Redis (usage unique), jamais dans l'URL. */
interface PendingConnection {
  siteId: string;
  userId: string;
  codeVerifier: string;
}

export type ConnectionOutcome = 'connected' | 'property-not-found' | 'error';

/** Contexte authentifié du chiffré : un jeton recopié sur la ligne d'un autre site est illisible. */
export function tokenContext(siteId: string): string {
  return `${siteId}:${PROVIDER}`;
}

/**
 * Connexion d'un site à Google Search Console (OAuth 2, PKCE, accès hors ligne). Le state lie
 * l'aller-retour au site et à l'utilisateur qui l'a lancé ; au retour, l'utilisateur de la
 * session doit être le même et toujours propriétaire du site. Les jetons sont chiffrés avant
 * d'être stockés ; la synchronisation des données est faite par le worker (file google-sync).
 */
@Injectable()
export class SearchConsoleService {
  private readonly logger = new Logger(SearchConsoleService.name);
  private readonly client: OAuth2Client | null;
  private readonly cipher: TokenCipher | null;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(REDIS) private readonly redis: Redis,
    @InjectQueue(QUEUES.googleSync) private readonly queue: Queue<SearchConsoleSyncJob>,
    config: ConfigService<ApiEnv, true>,
  ) {
    const clientId = config.get('GOOGLE_OAUTH_CLIENT_ID', { infer: true });
    const clientSecret = config.get('GOOGLE_OAUTH_CLIENT_SECRET', { infer: true });
    const redirectUri = config.get('GOOGLE_OAUTH_REDIRECT_URI', { infer: true });
    const enabled = Boolean(clientId && clientSecret && redirectUri);
    this.client = enabled ? new OAuth2Client({ clientId, clientSecret, redirectUri }) : null;
    this.cipher = enabled
      ? tokenCipherFromEnv({
          TOKEN_ENCRYPTION_KEY: config.get('TOKEN_ENCRYPTION_KEY', { infer: true }),
          TOKEN_ENCRYPTION_KEY_VERSION: config.get('TOKEN_ENCRYPTION_KEY_VERSION', { infer: true }),
          TOKEN_ENCRYPTION_OLD_KEYS: config.get('TOKEN_ENCRYPTION_OLD_KEYS', { infer: true }),
        })
      : null;
  }

  get enabled(): boolean {
    return this.client !== null;
  }

  /** URL de consentement Google pour ce site. 404 si Google n'est pas configuré. */
  async start(siteId: string, userId: string): Promise<string> {
    const client = this.requireClient();
    const { codeVerifier, codeChallenge } = await client.generateCodeVerifierAsync();
    const state = generateOpaqueToken();
    const pending: PendingConnection = { siteId, userId, codeVerifier };
    await this.redis.set(stateKey(state), JSON.stringify(pending), 'EX', STATE_TTL_SECONDS);
    return client.generateAuthUrl({
      access_type: 'offline',
      // Toujours un refresh token, même si le compte avait déjà autorisé l'application.
      prompt: 'consent',
      include_granted_scopes: false,
      scope: SCOPES,
      state,
      code_challenge: codeChallenge,
      code_challenge_method: CodeChallengeMethod.S256,
    });
  }

  /**
   * Retour de Google. Ne lève jamais : renvoie le site concerné (s'il est connu) et l'issue,
   * affichée par le dashboard. Le détail d'une erreur reste dans les journaux.
   */
  async finish(
    params: { code?: string; state?: string; error?: string },
    userId: string,
  ): Promise<{ siteId: string | null; outcome: ConnectionOutcome }> {
    const pending = params.state ? await this.takePending(params.state) : null;
    if (!pending || pending.userId !== userId) {
      this.logger.warn(
        'Retour Search Console refusé : state inconnu, expiré ou autre utilisateur.',
      );
      return { siteId: null, outcome: 'error' };
    }
    const { siteId } = pending;
    if (params.error || !params.code) return { siteId, outcome: 'error' };

    try {
      // Toujours propriétaire du site (les droits ont pu changer pendant l'aller-retour).
      const membership = await this.prisma.siteMember.findUnique({
        where: { siteId_userId: { siteId, userId } },
        select: { role: true, site: { select: { status: true } } },
      });
      if (membership?.role !== 'OWNER' || membership.site.status === 'CLOSED') {
        return { siteId: null, outcome: 'error' };
      }

      const client = this.requireClient();
      const { tokens } = await client.getToken({
        code: params.code,
        codeVerifier: pending.codeVerifier,
      });
      if (!tokens.refresh_token || !tokens.access_token) {
        throw new Error('Google n’a pas fourni de refresh token.');
      }
      const granted = (tokens.scope ?? '').split(' ');
      if (!granted.includes(SCOPES[0] as string)) {
        // Case « Search Console » décochée sur l'écran de consentement.
        return { siteId, outcome: 'error' };
      }

      const [property, accountEmail] = await Promise.all([
        this.findProperty(siteId, tokens.access_token),
        this.accountEmail(tokens.access_token),
      ]);
      await this.save(siteId, {
        refreshToken: tokens.refresh_token,
        accessToken: tokens.access_token,
        expiresAt: tokens.expiry_date ? new Date(tokens.expiry_date) : null,
        scopes: granted,
        property,
        accountEmail,
      });
      if (!property) return { siteId, outcome: 'property-not-found' };

      await this.queue.add(
        GOOGLE_SYNC_JOBS.searchConsole,
        { siteId, initial: true },
        searchConsoleSyncOptions(siteId, parisDay(new Date()), true),
      );
      return { siteId, outcome: 'connected' };
    } catch (error) {
      this.logger.error(`Connexion Search Console du site ${siteId} : ${String(error)}`);
      return { siteId, outcome: 'error' };
    }
  }

  /** Déconnexion : jetons révoqués chez Google (au mieux) puis effacés. Données gardées. */
  async disconnect(siteId: string): Promise<void> {
    const integration = await this.prisma.integration.findUnique({
      where: { siteId_provider: { siteId, provider: PROVIDER } },
      select: { refreshTokenEncrypted: true, encryptionKeyVersion: true },
    });
    if (!integration) throw new NotFoundException();
    if (integration.refreshTokenEncrypted && this.client && this.cipher) {
      try {
        const token = this.cipher.decrypt(
          integration.refreshTokenEncrypted,
          integration.encryptionKeyVersion,
          tokenContext(siteId),
        );
        await this.client.revokeToken(token);
      } catch (error) {
        this.logger.warn(`Révocation Search Console du site ${siteId} : ${String(error)}`);
      }
    }
    await this.prisma.integration.updateMany({
      where: { siteId, provider: PROVIDER },
      data: {
        status: 'REVOKED',
        accessTokenEncrypted: null,
        refreshTokenEncrypted: null,
        tokenExpiresAt: null,
        lastError: null,
      },
    });
  }

  private async takePending(state: string): Promise<PendingConnection | null> {
    const raw = await this.redis.getdel(stateKey(state));
    if (!raw) return null;
    try {
      return JSON.parse(raw) as PendingConnection;
    } catch {
      return null;
    }
  }

  /** Propriété Search Console correspondant à l'un des domaines actifs du site. */
  private async findProperty(siteId: string, accessToken: string): Promise<string | null> {
    // Domaines du client seulement : les sous-domaines Weboria ne sont pas à lui dans Google.
    const domains = await this.prisma.domain.findMany({
      where: { siteId, type: 'CUSTOM' },
      select: { hostname: true, status: true, isPrimary: true },
      orderBy: { isPrimary: 'desc' },
    });
    const hostnames = domains
      .filter((domain) => isServableDomain(domain.status))
      .map((domain) => domain.hostname);
    const response = await fetch('https://www.googleapis.com/webmasters/v3/sites', {
      headers: { authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Liste des propriétés : HTTP ${response.status}`);
    const body = (await response.json()) as { siteEntry?: SearchConsoleSite[] };
    return pickSearchConsoleProperty(body.siteEntry ?? [], hostnames);
  }

  private async accountEmail(accessToken: string): Promise<string | null> {
    try {
      const info = await this.requireClient().getTokenInfo(accessToken);
      return info.email ?? null;
    } catch {
      return null;
    }
  }

  private async save(
    siteId: string,
    data: {
      refreshToken: string;
      accessToken: string;
      expiresAt: Date | null;
      scopes: string[];
      property: string | null;
      accountEmail: string | null;
    },
  ): Promise<void> {
    const cipher = this.cipher as TokenCipher;
    const context = tokenContext(siteId);
    const refresh = cipher.encrypt(data.refreshToken, context);
    const access = cipher.encrypt(data.accessToken, context);
    const fields = {
      status: data.property ? ('CONNECTED' as const) : ('ERROR' as const),
      lastError: data.property ? null : INTEGRATION_ERRORS.propertyNotFound,
      externalId: data.property,
      accountEmail: data.accountEmail,
      scopes: data.scopes,
      refreshTokenEncrypted: refresh.data,
      accessTokenEncrypted: access.data,
      encryptionKeyVersion: refresh.keyVersion,
      tokenExpiresAt: data.expiresAt,
    };
    await this.prisma.integration.upsert({
      where: { siteId_provider: { siteId, provider: PROVIDER } },
      create: { siteId, provider: PROVIDER, ...fields },
      update: fields,
    });
  }

  private requireClient(): OAuth2Client {
    if (!this.client) throw new NotFoundException();
    return this.client;
  }
}

function stateKey(state: string): string {
  return `oauth:search-console:${state}`;
}
