#!/usr/bin/env bash
# Déploie un SHA sur un environnement Coolify (docs/exploitation.md, « Déployer ») :
#   COOLIFY_URL=… COOLIFY_TOKEN=… coolify-deploy.sh <uuid du service Coolify> <sha> [saveur de la landing]
# 1. fixe IMAGE_TAG (et LANDING_FLAVOR) dans les variables du service ;
# 2. lance le déploiement (Coolify tire les images, lance migrate, puis remplace les conteneurs).
set -euo pipefail

uuid="${1:?uuid du service Coolify}"
sha="${2:?SHA de l'image}"
flavor="${3:-production}"
: "${COOLIFY_URL:?}" "${COOLIFY_TOKEN:?}"
api="${COOLIFY_URL%/}/api/v1"
auth=(-H "Authorization: Bearer ${COOLIFY_TOKEN}" -H 'Content-Type: application/json')

set_env() {
  curl -fsS -X PATCH "${api}/services/${uuid}/envs" "${auth[@]}" \
    --data "{\"key\":\"$1\",\"value\":\"$2\",\"is_preview\":false}" > /dev/null
}

set_env IMAGE_TAG "${sha}"
set_env LANDING_FLAVOR "${flavor}"
curl -fsS "${api}/deploy?uuid=${uuid}&force=false" "${auth[@]}"
echo
echo "Déploiement de ${sha} demandé (service ${uuid})."
