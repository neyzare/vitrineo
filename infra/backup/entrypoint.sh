#!/usr/bin/env bash
# `cron` (défaut) : sauvegarde selon BACKUP_SCHEDULE (heure UTC) ; `backup` : une sauvegarde
# tout de suite ; `restore …` : voir restore.sh.
set -euo pipefail

case "${1:-cron}" in
  cron)
    : "${BACKUP_SCHEDULE:?BACKUP_SCHEDULE manquante (ex. 15 3 * * *)}"
    # Variables transmises aux tâches cron (crond ne les hérite pas).
    export -p > /etc/backup.env
    echo "${BACKUP_SCHEDULE} . /etc/backup.env && /usr/local/bin/backup.sh" > /etc/crontabs/root
    echo "Sauvegardes planifiées : ${BACKUP_SCHEDULE} (UTC)"
    exec crond -f -l 6
    ;;
  backup) exec /usr/local/bin/backup.sh ;;
  restore) shift; exec /usr/local/bin/restore.sh "$@" ;;
  *) exec "$@" ;;
esac
