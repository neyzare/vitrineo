#!/usr/bin/env bash
# Déploie un SHA sur un environnement Coolify (docs/exploitation.md, « Déployer ») :
#   COOLIFY_URL=… COOLIFY_TOKEN=… HEALTH_URL=… coolify-deploy.sh <uuid> <sha> [saveur de la landing]
# 1. fixe IMAGE_TAG (et LANDING_FLAVOR) dans les variables du service ;
# 2. lance le déploiement (Coolify tire les images, lance migrate, puis remplace les conteneurs) ;
# 3. attend que HEALTH_URL (https://app.<domaine>/api/health) annonce le nouveau SHA : un échec
#    de migrate ou un conteneur qui ne démarre pas fait échouer le workflow.
set -euo pipefail

uuid="${1:?uuid du service Coolify}"
sha="${2:?SHA de l’image}"
flavor="${3:-production}"
: "${COOLIFY_URL:?}" "${COOLIFY_TOKEN:?}" "${HEALTH_URL:?}"
[[ "${sha}" =~ ^[0-9a-f]{40}$ ]] || { echo "SHA invalide : ${sha}" >&2; exit 1; }
case "${COOLIFY_URL}" in
  https://*) ;;
  *) echo "COOLIFY_URL doit être en https (le jeton d'API passerait en clair)." >&2; exit 1 ;;
esac
api="${COOLIFY_URL%/}/api/v1"
auth=(-H "Authorization: Bearer ${COOLIFY_TOKEN}" -H 'Content-Type: application/json')

set_env() {
  curl -fsS -X PATCH "${api}/services/${uuid}/envs" "${auth[@]}" \
    --data "{\"key\":\"$1\",\"value\":\"$2\",\"is_preview\":false}" > /dev/null
}

set_env IMAGE_TAG "${sha}"
set_env LANDING_FLAVOR "${flavor}"
curl -fsS "${api}/deploy?uuid=${uuid}&force=false" "${auth[@]}" > /dev/null
echo "Déploiement de ${sha} demandé (service ${uuid}), attente de la nouvelle version…"

# Jusqu'à 15 minutes : tirage des images, migrations, remplacement des conteneurs.
for _ in $(seq 1 90); do
  version="$(curl -fsS -m 5 "${HEALTH_URL}" 2>/dev/null | jq -r '.version // empty' || true)"
  if [ "${version}" = "${sha}" ]; then
    echo "Version ${sha} en service."
    exit 0
  fi
  sleep 10
done
echo "La version ${sha} n'est pas en service après 15 minutes (dernière vue : ${version:-aucune})." >&2
echo "Voir le déploiement dans Coolify (journaux de migrate, api, worker)." >&2
exit 1
