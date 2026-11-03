import { Injectable, Logger } from '@nestjs/common';
import { Prisma, PrismaService } from '@weboria/server-prisma';
import {
  addDays,
  ANALYTICS_LIMITS,
  OTHER_KEY,
  SITE_PAGE_LABELS,
  parisDay,
  startOfParisDay,
} from '@weboria/shared-types';

/**
 * Agrégats quotidiens (DailyStat), recalculés entièrement pour un jour de Paris à partir des
 * événements bruts et des prospects : idempotent, un recalcul corrige le précédent.
 *
 * Une seule requête pour tous les sites du jour : les événements de la journée sont lus une
 * fois (index BRIN sur `createdAt`, une ou deux partitions). Chaque ligne produite est
 * regroupée et clé par son propre `siteId` : aucune donnée ne passe d'un site à l'autre.
 * Un verrou consultatif sérialise les recalculs (agrégation horaire et consolidation de nuit).
 */
/** Pages fixes de tous les sites (accueil, mentions légales…). */
const FIXED_PATHS = Object.keys(SITE_PAGE_LABELS);

@Injectable()
export class DailyStatsService {
  private readonly logger = new Logger(DailyStatsService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Recalcule un jour (`AAAA-MM-JJ`, jour de Paris). Renvoie le nombre de sites mis à jour. */
  async aggregateDay(day: string): Promise<number> {
    // Colonnes `timestamp` sans fuseau, en UTC : bornes passées en texte UTC, pour ne pas
    // dépendre du fuseau de la session PostgreSQL.
    const start = utc(startOfParisDay(day));
    const end = utc(startOfParisDay(addDays(day, 1)));
    const [, count] = await this.prisma.$transaction([
      this.prisma.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('analytics:daily-stats'))`,
      this.prisma.$executeRaw(Prisma.sql`
        WITH site_pages AS (
          -- Pages des sites multipages (version en ligne) : seuls chemins gardés en plus des
          -- pages fixes. Un chemin inventé (robot, envoi forgé à /collect) est regroupé.
          SELECT s."id" AS "siteId", '/' || (p->>'slug') AS "path"
          FROM "Site" s
          JOIN "SiteContent" c ON c."id" = s."publishedContentId"
          CROSS JOIN LATERAL jsonb_array_elements(COALESCE(c."data"->'pages', '[]'::jsonb)) p
        ),
        ev AS (
          SELECT e."siteId", e."type",
                 CASE WHEN e."path" = ANY(${FIXED_PATHS}::text[]) OR sp."path" IS NOT NULL
                      THEN e."path" ELSE ${OTHER_KEY} END AS "path",
                 e."trafficSource", e."device", e."isEntry", e."city", e."engagedSeconds",
                 e."sessionId", COALESCE(e."utmCampaign", e."utmSource") AS "campaign",
                 e."createdAt", e."id"
          FROM "AnalyticsEvent" e
          LEFT JOIN site_pages sp ON sp."siteId" = e."siteId" AND sp."path" = e."path"
          WHERE e."createdAt" >= ${start}::timestamp AND e."createdAt" < ${end}::timestamp
        ),
        base AS (
          SELECT "siteId",
            COUNT(*) FILTER (WHERE "type" = 'PAGE_VIEW' AND "isEntry")::int AS "visits",
            COUNT(*) FILTER (WHERE "type" = 'PAGE_VIEW')::int AS "pageViews",
            COUNT(*) FILTER (WHERE "type" = 'CALL_CLICK')::int AS "callClicks",
            COUNT(*) FILTER (WHERE "type" = 'EMAIL_CLICK')::int AS "emailClicks",
            COUNT(*) FILTER (WHERE "type" = 'FORM_SUBMIT')::int AS "formSubmits",
            COUNT(*) FILTER (WHERE "type" = 'PAGE_VIEW' AND "isEntry" AND "device" = 'MOBILE')::int AS "mobileVisits",
            COUNT(*) FILTER (WHERE "type" = 'PAGE_VIEW' AND "isEntry" AND "device" = 'DESKTOP')::int AS "desktopVisits",
            COUNT(*) FILTER (WHERE "type" = 'PAGE_VIEW' AND "isEntry" AND "device" = 'TABLET')::int AS "tabletVisits",
            COALESCE(SUM("engagedSeconds") FILTER (WHERE "type" = 'ENGAGEMENT'), 0)::int AS "engagedSeconds",
            COUNT(*) FILTER (WHERE "type" = 'FORM_START')::int AS "formStarts",
            COUNT(*) FILTER (WHERE "type" = 'CONSENT_ACCEPT')::int AS "consentAccepted",
            COUNT(*) FILTER (WHERE "type" = 'CONSENT_REFUSE')::int AS "consentRefused"
          FROM ev
          GROUP BY "siteId"
        ),
        -- Visites suivies (visiteurs ayant accepté) : pages vues et dernière page de chacune.
        -- Une visite à cheval sur minuit compte pour chacun des deux jours.
        sessions AS (
          SELECT "siteId", "sessionId", COUNT(*) AS "views",
                 (array_agg("path" ORDER BY "createdAt" DESC, "id" DESC))[1] AS "exitPath"
          FROM ev WHERE "type" = 'PAGE_VIEW' AND "sessionId" IS NOT NULL
          GROUP BY 1, 2
        ),
        session_stats AS (
          SELECT "siteId", COUNT(*)::int AS "trackedVisits",
                 COUNT(*) FILTER (WHERE "views" = 1)::int AS "bouncedVisits"
          FROM sessions GROUP BY "siteId"
        ),
        by_exit AS (
          SELECT "siteId", jsonb_object_agg("exitPath", "n") AS "counts"
          FROM (SELECT "siteId", "exitPath", COUNT(*)::int AS "n" FROM sessions GROUP BY 1, 2) t
          GROUP BY "siteId"
        ),
        by_campaign AS (
          SELECT "siteId", jsonb_object_agg("key", "n") AS "counts"
          FROM (
            SELECT "siteId",
                   CASE WHEN "rank" <= ${ANALYTICS_LIMITS.campaignsPerDay} THEN "campaign" ELSE ${OTHER_KEY} END AS "key",
                   SUM("n")::int AS "n"
            FROM (
              SELECT "siteId", "campaign", COUNT(*) AS "n",
                     ROW_NUMBER() OVER (PARTITION BY "siteId" ORDER BY COUNT(*) DESC, "campaign") AS "rank"
              FROM ev WHERE "type" = 'PAGE_VIEW' AND "isEntry" AND "campaign" IS NOT NULL
              GROUP BY 1, 2
            ) ranked
            GROUP BY 1, 2
          ) t
          GROUP BY "siteId"
        ),
        by_source AS (
          SELECT "siteId", jsonb_object_agg("key", "n") AS "counts"
          FROM (
            SELECT "siteId", "trafficSource"::text AS "key", COUNT(*)::int AS "n"
            FROM ev WHERE "type" = 'PAGE_VIEW' AND "isEntry"
            GROUP BY 1, 2
          ) t
          GROUP BY "siteId"
        ),
        by_path AS (
          SELECT "siteId", jsonb_object_agg("key", "n") AS "counts"
          FROM (
            SELECT "siteId",
                   CASE WHEN "rank" <= ${ANALYTICS_LIMITS.pathsPerDay} THEN "path" ELSE ${OTHER_KEY} END AS "key",
                   SUM("n")::int AS "n"
            FROM (
              -- Chemins déjà regroupés (« * ») classés en dernier : les places sont aux pages.
              SELECT "siteId", "path", COUNT(*) AS "n",
                     ROW_NUMBER() OVER (
                       PARTITION BY "siteId" ORDER BY ("path" = ${OTHER_KEY}), COUNT(*) DESC, "path"
                     ) AS "rank"
              FROM ev WHERE "type" = 'PAGE_VIEW'
              GROUP BY 1, 2
            ) ranked
            GROUP BY 1, 2
          ) t
          GROUP BY "siteId"
        ),
        by_city AS (
          SELECT "siteId", jsonb_object_agg("key", "n") AS "counts"
          FROM (
            SELECT "siteId",
                   CASE WHEN "rank" <= ${ANALYTICS_LIMITS.citiesPerDay} THEN "city" ELSE ${OTHER_KEY} END AS "key",
                   SUM("n")::int AS "n"
            FROM (
              SELECT "siteId", "city", COUNT(*) AS "n",
                     ROW_NUMBER() OVER (PARTITION BY "siteId" ORDER BY COUNT(*) DESC, "city") AS "rank"
              FROM ev WHERE "type" = 'PAGE_VIEW' AND "isEntry" AND "city" IS NOT NULL
              GROUP BY 1, 2
            ) ranked
            GROUP BY 1, 2
          ) t
          GROUP BY "siteId"
        ),
        -- Demandes reçues ce jour-là (saisies à la main exclues : ce ne sont pas des demandes
        -- arrivées par le site ou le téléphone).
        leads AS (
          SELECT "siteId", COUNT(*)::int AS "n"
          FROM "Lead"
          WHERE "receivedAt" >= ${start}::timestamp AND "receivedAt" < ${end}::timestamp
            AND "channel" <> 'MANUAL'
          GROUP BY "siteId"
        )
        INSERT INTO "DailyStat" (
          "siteId", "date", "visits", "pageViews", "callClicks", "emailClicks", "formSubmits",
          "leads", "mobileVisits", "desktopVisits", "tabletVisits", "engagedSeconds",
          "visitsBySource", "pageViewsByPath", "visitsByCity", "formStarts", "consentAccepted",
          "consentRefused", "trackedVisits", "bouncedVisits", "visitsByCampaign", "exitsByPath",
          "updatedAt"
        )
        SELECT COALESCE(b."siteId", l."siteId"), ${day}::date,
               COALESCE(b."visits", 0), COALESCE(b."pageViews", 0), COALESCE(b."callClicks", 0),
               COALESCE(b."emailClicks", 0), COALESCE(b."formSubmits", 0), COALESCE(l."n", 0),
               COALESCE(b."mobileVisits", 0), COALESCE(b."desktopVisits", 0),
               COALESCE(b."tabletVisits", 0), COALESCE(b."engagedSeconds", 0),
               COALESCE(s."counts", '{}'::jsonb), COALESCE(p."counts", '{}'::jsonb),
               COALESCE(c."counts", '{}'::jsonb), COALESCE(b."formStarts", 0),
               COALESCE(b."consentAccepted", 0), COALESCE(b."consentRefused", 0),
               COALESCE(ss."trackedVisits", 0), COALESCE(ss."bouncedVisits", 0),
               COALESCE(bc."counts", '{}'::jsonb), COALESCE(x."counts", '{}'::jsonb), now()
        FROM base b
        FULL OUTER JOIN leads l ON l."siteId" = b."siteId"
        LEFT JOIN by_source s ON s."siteId" = b."siteId"
        LEFT JOIN by_path p ON p."siteId" = b."siteId"
        LEFT JOIN by_city c ON c."siteId" = b."siteId"
        LEFT JOIN session_stats ss ON ss."siteId" = b."siteId"
        LEFT JOIN by_campaign bc ON bc."siteId" = b."siteId"
        LEFT JOIN by_exit x ON x."siteId" = b."siteId"
        ON CONFLICT ("siteId", "date") DO UPDATE SET
          "visits" = EXCLUDED."visits",
          "pageViews" = EXCLUDED."pageViews",
          "callClicks" = EXCLUDED."callClicks",
          "emailClicks" = EXCLUDED."emailClicks",
          "formSubmits" = EXCLUDED."formSubmits",
          "leads" = EXCLUDED."leads",
          "mobileVisits" = EXCLUDED."mobileVisits",
          "desktopVisits" = EXCLUDED."desktopVisits",
          "tabletVisits" = EXCLUDED."tabletVisits",
          "engagedSeconds" = EXCLUDED."engagedSeconds",
          "visitsBySource" = EXCLUDED."visitsBySource",
          "pageViewsByPath" = EXCLUDED."pageViewsByPath",
          "visitsByCity" = EXCLUDED."visitsByCity",
          "formStarts" = EXCLUDED."formStarts",
          "consentAccepted" = EXCLUDED."consentAccepted",
          "consentRefused" = EXCLUDED."consentRefused",
          "trackedVisits" = EXCLUDED."trackedVisits",
          "bouncedVisits" = EXCLUDED."bouncedVisits",
          "visitsByCampaign" = EXCLUDED."visitsByCampaign",
          "exitsByPath" = EXCLUDED."exitsByPath",
          "updatedAt" = EXCLUDED."updatedAt"
      `),
      // Lignes du jour non recalculées (plus aucun événement ni demande, ex. seul prospect
      // supprimé) : leur compteur de demandes est remis à zéro. `now()` est fixe dans la
      // transaction ; les lignes écrites juste avant ont cet instant arrondi à la milliseconde
      // (colonne timestamp(3)), d'où la marge d'une milliseconde.
      this.prisma.$executeRaw`
        UPDATE "DailyStat" SET "leads" = 0, "updatedAt" = now()
        WHERE "date" = ${day}::date
          AND "updatedAt" < now() - interval '1 millisecond'
          AND "leads" <> 0
      `,
    ]);
    return count;
  }

  /**
   * Passage horaire : le jour en cours, et la veille pendant la première heure après minuit
   * (pour les derniers événements de la veille) ou en rattrapage (démarrage du worker).
   */
  async aggregateRecent(now = new Date(), withYesterday = false): Promise<void> {
    const today = parisDay(now);
    const days =
      withYesterday || parisDay(new Date(now.getTime() - 60 * 60_000)) !== today
        ? [addDays(today, -1), today]
        : [today];
    for (const day of days) {
      const sites = await this.aggregateDay(day);
      this.logger.log(`Statistiques du ${day} : ${sites} site(s)`);
    }
  }

  /** Consolidation de nuit : J-1 et J-2 (événements arrivés en retard). */
  async consolidate(now = new Date()): Promise<void> {
    const today = parisDay(now);
    for (const day of [addDays(today, -2), addDays(today, -1)]) {
      const sites = await this.aggregateDay(day);
      this.logger.log(`Consolidation du ${day} : ${sites} site(s)`);
    }
  }
}

/** Instant UTC au format accepté par `::timestamp` (sans fuseau). */
function utc(instant: Date): string {
  return instant.toISOString().replace('T', ' ').replace('Z', '');
}
