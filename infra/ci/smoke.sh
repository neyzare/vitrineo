#!/usr/bin/env bash
# Test de fumée des images publiées : démarre la stack de production avec les ressources locales
# (infra/local), puis vérifie chaque service à travers Caddy. Échoue au premier écart.
#   IMAGE_REGISTRY=ghcr.io/neyzare IMAGE_TAG=<sha> infra/ci/smoke.sh
set -euo pipefail

export IMAGE_REGISTRY="${IMAGE_REGISTRY:-local}" IMAGE_TAG="${IMAGE_TAG:-local}"
export LANDING_FLAVOR="${LANDING_FLAVOR:-preprod-local}"
compose=(docker compose -p vitrio-smoke -f docker-compose.prod.yml
  -f infra/local/docker-compose.preprod-local.yml --env-file infra/local/preprod-local.env)
trap '"${compose[@]}" logs --tail 50 api worker sites migrate || true; "${compose[@]}" down -v' EXIT

"${compose[@]}" up -d --wait --wait-timeout 300

check() {
  local url="$1" expected="$2"
  local code
  code="$(curl -sk -o /dev/null -w '%{http_code}' "${url}")"
  if [ "${code}" != "${expected}" ]; then
    echo "Échec : ${url} a répondu ${code} (attendu ${expected})." >&2
    exit 1
  fi
  echo "ok ${code} ${url}"
}

base=https://vitrio.localhost:18443
app=https://app.vitrio.localhost:18443
check "${base}/" 200
check "${base}/cgv/" 200
check "${base}/page-inexistante" 404
check "${app}/" 200
check "${app}/config.json" 200
check "${app}/api/health/ready" 200
check "${app}/api/internal/domains/check?domain=a.fr" 404
check "https://api.vitrio.localhost:18443/api/health" 200
check "https://inconnu.vitrio.localhost:18443/" 404
curl -sk "${app}/config.json" | grep -q '"sentryDsn"' || { echo "config.json invalide" >&2; exit 1; }
echo "Test de fumée réussi."
