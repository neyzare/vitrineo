/**
 * Lance à la main le rapport mensuel (ou la détection ponctuelle) d'un site, traité par le
 * worker comme le job planifié :
 *
 *   pnpm report:run                         rapport du mois dernier, site de démo (seed)
 *   pnpm report:run --site <id> --month 2026-09
 *   pnpm report:run --detect                détection hebdomadaire, site de démo
 *
 * Un rapport existant pour ce mois est remplacé ; l'e-mail n'est envoyé que s'il ne l'a
 * jamais été (Mailpit en local : http://localhost:8025).
 */
import 'dotenv/config';
import { parseArgs } from 'node:util';
import { PrismaPg } from '@prisma/adapter-pg';
import { QUEUES, REPORT_JOBS } from '@weboria/server-queues';
import { Queue } from 'bullmq';
import { PrismaClient } from '../../libs/server/prisma/src/generated/client';
import { previousMonth } from '../../apps/worker/src/reports/report-data';

const DEMO_SLUG = 'plomberie-martin';

const { values } = parseArgs({
  options: {
    site: { type: 'string' },
    month: { type: 'string' },
    detect: { type: 'boolean', default: false },
  },
});

async function main(): Promise<void> {
  const databaseUrl = process.env['DATABASE_URL'];
  const redisUrl = process.env['REDIS_URL'];
  if (!databaseUrl || !redisUrl) throw new Error('DATABASE_URL et REDIS_URL sont nécessaires.');
  if (values.month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(values.month)) {
    throw new Error('--month au format AAAA-MM (ex. 2026-09).');
  }
  if (
    values.site &&
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(values.site)
  ) {
    throw new Error('--site attend l’identifiant (UUID) du site.');
  }

  let siteId = values.site;
  if (!siteId) {
    const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
    const site = await prisma.site.findUnique({ where: { slug: DEMO_SLUG }, select: { id: true } });
    await prisma.$disconnect();
    if (!site) throw new Error('Site de démo introuvable : lancez pnpm prisma db seed.');
    siteId = site.id;
  }

  const queue = new Queue(QUEUES.reports, { connection: { url: redisUrl } });
  if (values.detect) {
    await queue.add(REPORT_JOBS.detect, { siteId }, { jobId: `detect-manual-${Date.now()}` });
    console.log(`Détection demandée pour le site ${siteId}.`);
  } else {
    const month = values.month ? `${values.month}-01` : previousMonth();
    await queue.add(
      REPORT_JOBS.generate,
      { siteId, month, force: true },
      { jobId: `report-manual-${siteId}-${month}-${Date.now()}`, attempts: 1 },
    );
    console.log(`Rapport de ${month} demandé pour le site ${siteId} (traité par le worker).`);
  }
  await queue.close();
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
