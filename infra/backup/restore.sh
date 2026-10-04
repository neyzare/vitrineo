#!/usr/bin/env bash
# Restauration d'une sauvegarde dans une base (docs/exploitation.md, « Restaurer ») :
#   restore.sh <clé S3 | latest> <URL de la base cible>
# Clé privée age dans le fichier AGE_IDENTITY_FILE (jamais stockée sur le serveur de
# production : montée seulement le temps de la restauration). La base cible est vidée des objets
# restaurés (--clean) : restaurer d'abord dans une base neuve, vérifier, puis basculer.
set -euo pipefail

source_key="${1:?Usage : restore.sh <clé S3 | latest> <URL de la base cible>}"
target="${2:?Usage : restore.sh <clé S3 | latest> <URL de la base cible>}"
: "${AGE_IDENTITY_FILE:?}" "${BACKUP_S3_BUCKET:?}" "${BACKUP_S3_ENDPOINT:?}"
export AWS_ACCESS_KEY_ID="${BACKUP_S3_ACCESS_KEY_ID:?}"
export AWS_SECRET_ACCESS_KEY="${BACKUP_S3_SECRET_ACCESS_KEY:?}"
export AWS_DEFAULT_REGION="${BACKUP_S3_REGION:-us-east-1}"
# Seules les sauvegardes validées (postgres/), jamais incomplete/.
prefix="${BACKUP_ENVIRONMENT:?BACKUP_ENVIRONMENT manquante}/postgres/"

if [ "${source_key}" = "latest" ]; then
  source_key="$(aws s3api list-objects-v2 --endpoint-url "${BACKUP_S3_ENDPOINT}" \
    --bucket "${BACKUP_S3_BUCKET}" --prefix "${prefix}" \
    --query 'sort_by(Contents, &LastModified)[-1].Key' --output text)"
  if [ -z "${source_key}" ] || [ "${source_key}" = "None" ]; then
    echo "Aucune sauvegarde sous ${prefix}." >&2
    exit 1
  fi
fi

echo "Restauration de ${source_key}…"
aws s3 cp --endpoint-url "${BACKUP_S3_ENDPOINT}" "s3://${BACKUP_S3_BUCKET}/${source_key}" - --only-show-errors \
  | age --decrypt --identity "${AGE_IDENTITY_FILE}" \
  | pg_restore --clean --if-exists --no-owner --no-privileges --exit-on-error --dbname "${target}"
echo "Restauration terminée."
