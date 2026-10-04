#!/usr/bin/env bash
# Sauvegarde de la base : pg_dump (format personnalisé, compressé) | age | stockage S3.
# Le fichier n'est jamais écrit en clair sur le disque. La rétention est assurée par les
# règles de cycle de vie du bucket, et les clés d'accès n'ont pas le droit de supprimer.
set -euo pipefail

: "${DATABASE_URL:?}" "${BACKUP_AGE_RECIPIENT:?}" "${BACKUP_S3_BUCKET:?}" "${BACKUP_S3_ENDPOINT:?}"
export AWS_ACCESS_KEY_ID="${BACKUP_S3_ACCESS_KEY_ID:?}"
export AWS_SECRET_ACCESS_KEY="${BACKUP_S3_SECRET_ACCESS_KEY:?}"
export AWS_DEFAULT_REGION="${BACKUP_S3_REGION:-us-east-1}"

stamp="$(date -u +%Y-%m-%dT%H%M%SZ)"
key="${BACKUP_ENVIRONMENT:-production}/postgres/${stamp}.dump.age"
s3=(aws s3 --endpoint-url "${BACKUP_S3_ENDPOINT}")

echo "Sauvegarde ${key}…"
pg_dump --format=custom --compress=6 --no-owner --no-privileges "${DATABASE_URL}" \
  | age --encrypt --recipient "${BACKUP_AGE_RECIPIENT}" \
  | "${s3[@]}" cp - "s3://${BACKUP_S3_BUCKET}/${key}" --only-show-errors

size="$(aws s3api head-object --endpoint-url "${BACKUP_S3_ENDPOINT}" \
  --bucket "${BACKUP_S3_BUCKET}" --key "${key}" --query ContentLength --output text)"
if [ "${size:-0}" -lt 1024 ]; then
  echo "Sauvegarde suspecte : ${size} octets." >&2
  exit 1
fi
echo "Sauvegarde terminée : ${key} (${size} octets)."

# Sonde de réception (Uptime Kuma en mode push, Healthchecks.io…) : alerte si rien depuis 26 h.
if [ -n "${BACKUP_HEARTBEAT_URL:-}" ]; then
  curl -fsS -m 10 --retry 3 "${BACKUP_HEARTBEAT_URL}" > /dev/null
fi
