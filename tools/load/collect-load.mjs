// Test de charge de la collecte des statistiques (étape 08). Résultats et méthode :
// docs/architecture/analytics.md, section « Test de charge ».
//
// Prérequis : services locaux, API et worker lancés, serveur des sites construit et lancé
// avec TRUST_PROXY_HOPS=1 (chaque requête simule un visiteur différent via X-Forwarded-For).
//   node tools/load/collect-load.mjs [durée en s] [connexions]
import autocannon from 'autocannon';
import Redis from 'ioredis';

const DURATION = Number(process.argv[2] ?? 20);
const CONNECTIONS = Number(process.argv[3] ?? 50);
const SITES_URL = process.env.SITES_URL ?? 'http://localhost:4400';
const API_URL = process.env.API_URL ?? 'http://localhost:3000/api';
const HOST = process.env.LOAD_HOST ?? 'plomberie-martin.localhost';
const TOKEN = process.env.INTERNAL_API_TOKEN || 'dev-internal-token-weboria-not-for-production';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148';

let visitor = 0;
const nextIp = () => {
  visitor += 1;
  return `10.${(visitor >> 16) & 255}.${(visitor >> 8) & 255}.${visitor & 255}`;
};

function run(title, options) {
  return new Promise((resolve, reject) => {
    const instance = autocannon(
      { duration: DURATION, connections: CONNECTIONS, ...options },
      (error, result) => (error ? reject(error) : resolve(result)),
    );
    autocannon.track(instance, { renderProgressBar: false, renderResultsTable: false });
    console.log(`\n== ${title}`);
  });
}

function summary(result) {
  const statuses = Object.entries(result.statusCodeStats ?? {})
    .map(([code, { count }]) => `${code}: ${count}`)
    .join(', ');
  console.log(
    `débit moyen ${Math.round(result.requests.average)} req/s, latence p50 ${result.latency.p50} ms, ` +
      `p99 ${result.latency.p99} ms, erreurs ${result.errors}, délais dépassés ${result.timeouts} (${statuses})`,
  );
}

const redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379');

// 1. Chaîne complète : navigateur → serveur des sites (/collect) → API interne → Redis.
summary(
  await run('POST /collect (serveur des sites, chaîne complète)', {
    url: `${SITES_URL}/collect`,
    method: 'POST',
    headers: { host: HOST, 'content-type': 'text/plain;charset=UTF-8', 'user-agent': UA },
    setupClient: (client) => {
      client.setHeadersAndBody(undefined, JSON.stringify({ t: 'V', p: '/', r: '', e: 1 }));
    },
    requests: [
      {
        setupRequest: (request) => ({
          ...request,
          headers: { ...request.headers, 'x-forwarded-for': nextIp() },
        }),
      },
    ],
  }),
);

// 2. API interne seule (validation, résolution du site, limites, mise en file).
summary(
  await run('POST /api/internal/sites/collect (API seule)', {
    url: `${API_URL}/internal/sites/collect`,
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-internal-token': TOKEN },
    requests: [
      {
        setupRequest: (request) => ({
          ...request,
          body: JSON.stringify({
            host: HOST,
            clientIp: nextIp(),
            type: 'PAGE_VIEW',
            path: '/',
            entry: true,
            userAgent: UA,
          }),
        }),
      },
    ],
  }),
);

// 3. Écriture en base par le worker : 50 000 événements valides mis directement en file (les
// phases 1 et 2 sont plafonnées par la limite par site), puis temps de vidage.
const siteId = await redis.get(`site:host:${HOST}`);
if (!siteId || siteId === 'none') throw new Error(`Site inconnu pour ${HOST} (cache Redis vide).`);
const BACKLOG = Number(process.env.LOAD_BACKLOG ?? 50_000);
const now = Date.now();
for (let i = 0; i < BACKLOG; i += 5_000) {
  const batch = Array.from({ length: Math.min(5_000, BACKLOG - i) }, (_, j) =>
    JSON.stringify({
      id: crypto.randomUUID(),
      siteId,
      type: 'PAGE_VIEW',
      path: '/',
      trafficSource: 'DIRECT',
      device: 'MOBILE',
      isEntry: (i + j) % 3 === 0,
      city: null,
      engagedSeconds: null,
      createdAt: new Date(now - (i + j)).toISOString(),
    }),
  );
  await redis.rpush('analytics:events', ...batch);
}
console.log(`\n== Vidage par le worker : ${BACKLOG} événements mis en file`);
const start = Date.now();
while ((await redis.llen('analytics:events')) > 0) {
  await new Promise((resolve) => setTimeout(resolve, 250));
  if (Date.now() - start > 300_000) break;
}
const seconds = (Date.now() - start) / 1000;
console.log(
  `file vidée en ${seconds.toFixed(1)} s, soit ${Math.round(BACKLOG / seconds)} événements/s`,
);
await redis.quit();
