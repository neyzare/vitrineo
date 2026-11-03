#!/usr/bin/env bash
# Test de fumée des images publiées : démarre la stack de production avec les ressources locales
# (infra/local), puis vérifie chaque service à travers Caddy. Échoue au premier écart.
#   IMAGE_REGISTRY=ghcr.io/neyzare IMAGE_TAG=<sha> infra/ci/smoke.sh
set -euo pipefail

export IMAGE_REGISTRY="${IMAGE_REGISTRY:-local}" IMAGE_TAG="${IMAGE_TAG:-local}"
export LANDING_FLAVOR="${LANDING_FLAVOR:-preprod-local}"
compose=(docker compose -p weboria-smoke -f docker-compose.prod.yml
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

base=https://weboria.localhost:18443
app=https://app.weboria.localhost:18443
check "${base}/" 200
check "${base}/cgv/" 200
check "${base}/page-inexistante" 404
check "${app}/" 200
check "${app}/config.json" 200
check "${app}/api/health/ready" 200
check "${app}/api/internal/domains/check?domain=a.fr" 404
check "https://api.weboria.localhost:18443/api/health" 200
check "https://inconnu.weboria.localhost:18443/" 404
curl -sk "${app}/config.json" | grep -q '"sentryDsn"' || { echo "config.json invalide" >&2; exit 1; }

# `ask` de Caddy avec le vrai jeton (dans la query) : 404 attendu pour un domaine inconnu, jamais
# 401 (jeton rejeté : aucun domaine client n'obtiendrait de certificat).
token="$(grep '^INTERNAL_API_TOKEN=' infra/local/preprod-local.env | cut -d= -f2-)"
# wget sort en erreur sur une réponse 404 : on ne garde que le code relevé.
ask="$("${compose[@]}" exec -T caddy wget -S -q -O /dev/null \
  "http://api:3000/api/internal/domains/check?token=${token}&domain=inconnu-client.fr" 2>&1 \
  | grep -oE 'HTTP/1\.[01] [0-9]{3}' | tail -1 | cut -d' ' -f2 || true)"
if [ "${ask}" != "404" ]; then
  echo "Échec : ask a répondu ${ask:-rien} (attendu 404)." >&2
  exit 1
fi
echo "ok 404 ask (jeton accepté)"
echo "Test de fumée réussi."
