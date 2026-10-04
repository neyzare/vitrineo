#!/usr/bin/env bash
# `cron` (défaut) : sauvegarde selon BACKUP_SCHEDULE (heure UTC) ; `backup` : une sauvegarde
# tout de suite ; `restore …` : voir restore.sh.
set -euo pipefail

case "${1:-cron}" in
  cron)
    : "${BACKUP_SCHEDULE:?BACKUP_SCHEDULE manquante (ex. 15 3 * * *)}"
    # Sans sonde de réception, une sauvegarde qui n'a pas lieu passerait inaperçue.
    : "${BACKUP_HEARTBEAT_URL:?BACKUP_HEARTBEAT_URL manquante (sonde de réception)}"
    # Variables transmises aux tâches cron (crond ne les hérite pas). Format `declare -x` de
    # bash : la tâche est donc lancée par bash (le /bin/sh de busybox ne le lirait pas). Sortie
    # de la tâche renvoyée vers celle du conteneur (journaux Coolify).
    export -p > /etc/backup.env
    chmod 600 /etc/backup.env
    echo "${BACKUP_SCHEDULE} /bin/bash -c '. /etc/backup.env && /usr/local/bin/backup.sh' > /proc/1/fd/1 2> /proc/1/fd/2" > /etc/crontabs/root
    echo "Sauvegardes planifiées : ${BACKUP_SCHEDULE} (UTC)"
    exec crond -f -l 6
    ;;
  backup) exec /usr/local/bin/backup.sh ;;
  restore) shift; exec /usr/local/bin/restore.sh "$@" ;;
  *) exec "$@" ;;
esac
