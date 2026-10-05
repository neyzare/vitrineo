// Test de charge des pages des sites clients (étape 17). Résultats : docs/audit.md.
//
// Mesure l'origine sans CDN, c'est-à-dire le pire cas (chaque requête manque le cache du
// CDN) : serveur des sites → API interne → cache Redis du contenu.
//
// Prérequis : services locaux, API lancée, serveur des sites construit et lancé
// (`PORT=4410 node dist/apps/sites/server/server.mjs`).
//   node tools/load/sites-load.mjs [durée en s] [connexions]
import autocannon from 'autocannon';

const DURATION = Number(process.argv[2] ?? 20);
const CONNECTIONS = Number(process.argv[3] ?? 50);
const SITES_URL = process.env.SITES_URL ?? 'http://localhost:4410';
const HOST = process.env.LOAD_HOST ?? 'plomberie-martin.localhost';
const PATHS = (process.env.LOAD_PATHS ?? '/,/confidentialite,/mentions-legales').split(',');

let n = 0;
for (const path of PATHS) {
  const result = await autocannon({
    url: `${SITES_URL}${path}`,
    duration: DURATION,
    connections: CONNECTIONS,
    headers: { host: HOST, 'accept-encoding': 'gzip' },
  });
  n += result.requests.total;
  const statuses = Object.entries(result.statusCodeStats ?? {})
    .map(([code, { count }]) => `${code}: ${count}`)
    .join(', ');
  console.log(
    `GET ${path} : ${Math.round(result.requests.average)} req/s, p50 ${result.latency.p50} ms, ` +
      `p99 ${result.latency.p99} ms, erreurs ${result.errors}, délais dépassés ${result.timeouts} (${statuses})`,
  );
}
console.log(`${n} requêtes au total.`);
