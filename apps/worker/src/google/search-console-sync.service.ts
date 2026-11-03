import { sitePlan } from '@weboria/site-schema';
import { hasFeature } from '@weboria/shared-types';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '@weboria/server-prisma';
import { type TokenCipher, tokenCipherFromEnv } from '@weboria/server-crypto';
import type { SearchConsoleSyncJob } from '@weboria/server-queues';
import { addDays, dateColumn, INTEGRATION_ERRORS, parisDay } from '@weboria/shared-types';
import { UnrecoverableError } from 'bullmq';
import { OAuth2Client } from 'google-auth-library';
import type { WorkerEnv } from '../config/env';

const PROVIDER = 'GOOGLE_SEARCH_CONSOLE' as const;
/** Première synchro : 3 mois d'historique (périodes « 3 mois » et comparaison 30 jours). */
const INITIAL_DAYS = 90;
/** Synchro quotidienne : Google consolide ses chiffres pendant 2 à 3 jours, on les relit. */
const DAILY_DAYS = 5;
const ROW_LIMIT = 25_000;
const INSERT_CHUNK = 5_000;

/** Erreur définitive : accès retiré par l'utilisateur ou refresh token expiré. */
export class AccessRevokedError extends Error {}

export interface SearchRow {
  date: string;
  query: string;
  impressions: number;
  clicks: number;
  position: number;
}

/** Même contexte que l'API au chiffrement (apps/api/src/integrations/search-console.service.ts). */
function tokenContext(siteId: string): string {
  return `${siteId}:${PROVIDER}`;
}

/**
 * Synchronisation des recherches Google d'un site (Search Console → SearchQueryStat). Relit
 * toute la fenêtre à chaque passage et la remplace : idempotent. Toutes les écritures sont
 * filtrées par le `siteId` du job.
 */
@Injectable()
export class SearchConsoleSyncService {
  private readonly logger = new Logger(SearchConsoleSyncService.name);
  private readonly clientId: string | undefined;
  private readonly clientSecret: string | undefined;
  private readonly cipher: TokenCipher | null;

  private readonly billingEnabled: boolean;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService<WorkerEnv, true>,
  ) {
    // Paiement configuré : les droits ne viennent que de l'abonnement (`sitePlan`).
    this.billingEnabled = !!config.get('STRIPE_SECRET_KEY', { infer: true });
    this.clientId = config.get('GOOGLE_OAUTH_CLIENT_ID', { infer: true });
    this.clientSecret = config.get('GOOGLE_OAUTH_CLIENT_SECRET', { infer: true });
    this.cipher =
      this.clientId && this.clientSecret
        ? tokenCipherFromEnv({
            TOKEN_ENCRYPTION_KEY: config.get('TOKEN_ENCRYPTION_KEY', { infer: true }),
            TOKEN_ENCRYPTION_KEY_VERSION: config.get('TOKEN_ENCRYPTION_KEY_VERSION', {
              infer: true,
            }),
            TOKEN_ENCRYPTION_OLD_KEYS: config.get('TOKEN_ENCRYPTION_OLD_KEYS', { infer: true }),
          })
        : null;
  }

  get enabled(): boolean {
    return this.cipher !== null;
  }

  /**
   * Sites dont la synchro quotidienne est due : connexion active et propriété trouvée, y
   * compris après un échec passager (retentée chaque jour). Pas après un accès retiré.
   */
  async connectedSiteIds(): Promise<string[]> {
    const rows = await this.prisma.integration.findMany({
      where: {
        provider: PROVIDER,
        externalId: { not: null },
        OR: [
          { status: 'CONNECTED' },
          { status: 'ERROR', lastError: INTEGRATION_ERRORS.syncFailed },
        ],
      },
      select: { siteId: true },
    });
    return rows.map((row) => row.siteId);
  }

  async sync(job: SearchConsoleSyncJob, now = new Date()): Promise<void> {
    const { siteId } = job;
    const integration = await this.prisma.integration.findUnique({
      where: { siteId_provider: { siteId, provider: PROVIDER } },
      select: {
        status: true,
        externalId: true,
        refreshTokenEncrypted: true,
        encryptionKeyVersion: true,
        lastError: true,
      },
    });
    if (
      !this.cipher ||
      !integration ||
      integration.status === 'REVOKED' ||
      integration.lastError === INTEGRATION_ERRORS.accessRevoked ||
      !integration.externalId ||
      !integration.refreshTokenEncrypted
    ) {
      return;
    }
    // Formule sans Search Console (passage à Essentiel, résiliation) : plus de synchro.
    const site = await this.prisma.site.findUnique({
      where: { id: siteId },
      select: { onboarding: true, subscription: { select: { plan: true, status: true } } },
    });
    if (!site || !hasFeature(sitePlan(site, this.billingEnabled), 'searchConsole')) return;

    const refreshToken = this.cipher.decrypt(
      integration.refreshTokenEncrypted,
      integration.encryptionKeyVersion,
      tokenContext(siteId),
    );
    // Fenêtre en jours de Paris, jusqu'à la veille (Google n'a rien pour aujourd'hui).
    const end = addDays(parisDay(now), -1);
    const start = addDays(end, -((job.initial ? INITIAL_DAYS : DAILY_DAYS) - 1));
    let rows: SearchRow[];
    try {
      const accessToken = await this.accessToken(refreshToken);
      rows = await this.fetchRows(integration.externalId, accessToken, start, end);
    } catch (error) {
      // Accès retiré : inutile de réessayer, le client doit reconnecter Search Console.
      if (error instanceof AccessRevokedError) {
        await this.markError(siteId, 'accessRevoked');
        throw new UnrecoverableError(error.message);
      }
      throw error;
    }

    // Rotation de clé : le refresh token est réécrit avec la clé courante.
    const reencrypted =
      integration.encryptionKeyVersion === this.cipher.currentKeyVersion
        ? null
        : this.cipher.encrypt(refreshToken, tokenContext(siteId));

    // Synchro initiale : jusqu'à 90 jours × toutes les recherches, plus long que les 5 s par
    // défaut d'une transaction interactive.
    await this.prisma.$transaction(
      async (tx) => {
        await tx.searchQueryStat.deleteMany({
          where: { siteId, date: { gte: dateColumn(start), lte: dateColumn(end) } },
        });
        for (let i = 0; i < rows.length; i += INSERT_CHUNK) {
          await tx.searchQueryStat.createMany({
            data: rows.slice(i, i + INSERT_CHUNK).map((row) => ({
              siteId,
              date: dateColumn(row.date),
              query: row.query,
              impressions: row.impressions,
              clicks: row.clicks,
              position: row.position,
            })),
            skipDuplicates: true,
          });
        }
        // Une déconnexion pendant la synchro l'emporte (REVOKED n'est pas écrasé).
        await tx.integration.updateMany({
          where: { siteId, provider: PROVIDER, status: { not: 'REVOKED' } },
          data: {
            status: 'CONNECTED',
            lastSyncedAt: now,
            lastError: null,
            ...(reencrypted
              ? {
                  refreshTokenEncrypted: reencrypted.data,
                  accessTokenEncrypted: null,
                  encryptionKeyVersion: reencrypted.keyVersion,
                }
              : {}),
          },
        });
      },
      { timeout: 120_000, maxWait: 10_000 },
    );
    this.logger.log(
      `Search Console du site ${siteId} : ${rows.length} ligne(s), ${start} → ${end}`,
    );
  }

  /** Dernière tentative échouée : l'écran Visibilité l'indique (les données restent). */
  async markSyncFailed(siteId: string): Promise<void> {
    await this.markError(siteId, 'syncFailed');
  }

  private async markError(siteId: string, code: keyof typeof INTEGRATION_ERRORS): Promise<void> {
    await this.prisma.integration.updateMany({
      where: { siteId, provider: PROVIDER, status: { not: 'REVOKED' } },
      data: { status: 'ERROR', lastError: INTEGRATION_ERRORS[code] },
    });
  }

  private async accessToken(refreshToken: string): Promise<string> {
    const client = new OAuth2Client({ clientId: this.clientId, clientSecret: this.clientSecret });
    client.setCredentials({ refresh_token: refreshToken });
    try {
      const { token } = await client.getAccessToken();
      if (!token) throw new Error('Jeton d’accès vide.');
      return token;
    } catch (error) {
      const reason = (error as { response?: { data?: { error?: string } } }).response?.data?.error;
      if (reason === 'invalid_grant') throw new AccessRevokedError('Accès Search Console retiré.');
      throw error;
    }
  }

  /** Toutes les lignes (jour × recherche) de la fenêtre, page par page. */
  async fetchRows(
    property: string,
    accessToken: string,
    start: string,
    end: string,
    fetcher: typeof fetch = fetch,
  ): Promise<SearchRow[]> {
    const url = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(property)}/searchAnalytics/query`;
    const rows: SearchRow[] = [];
    for (let startRow = 0; ; startRow += ROW_LIMIT) {
      const response = await fetcher(url, {
        method: 'POST',
        headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          startDate: start,
          endDate: end,
          dimensions: ['date', 'query'],
          rowLimit: ROW_LIMIT,
          startRow,
        }),
        signal: AbortSignal.timeout(30_000),
      });
      if (response.status === 401) {
        throw new AccessRevokedError('Search Console : HTTP 401');
      }
      if (response.status === 403) {
        // 403 vaut aussi pour les quotas : ceux-là sont réessayés, pas traités comme un retrait.
        const reason = await errorReason(response);
        if (!/rate|quota/i.test(reason)) {
          throw new AccessRevokedError(`Search Console : HTTP 403 (${reason || 'forbidden'})`);
        }
        throw new Error(`Search Console : quota atteint (${reason})`);
      }
      if (!response.ok) throw new Error(`Search Console : HTTP ${response.status}`);
      const body = (await response.json()) as {
        rows?: { keys?: string[]; impressions?: number; clicks?: number; position?: number }[];
      };
      const page = body.rows ?? [];
      for (const row of page) {
        const [date, query] = row.keys ?? [];
        if (!date || !query) continue;
        rows.push({
          date,
          query: query.slice(0, 500),
          impressions: Math.round(row.impressions ?? 0),
          clicks: Math.round(row.clicks ?? 0),
          position: row.position ?? 0,
        });
      }
      if (page.length < ROW_LIMIT) return rows;
    }
  }
}

/** Raison d'une erreur de l'API Google (`error.errors[0].reason` ou `error.status`). */
async function errorReason(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as {
      error?: { status?: string; errors?: { reason?: string }[] };
    };
    return body.error?.errors?.[0]?.reason ?? body.error?.status ?? '';
  } catch {
    return '';
  }
}
