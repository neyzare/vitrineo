# Sauvegardes chiffrées de PostgreSQL (docs/exploitation.md) : pg_dump au format personnalisé,
# chiffré avec age (clé publique seulement sur le serveur), envoyé sur un stockage S3.
# pg_dump de la même version majeure que le serveur (PostgreSQL 16).
FROM postgres:16-alpine@sha256:e7642ac3e515e24afb33f63eb6a21f3326e4c0ae6110129f5ef206ee48502c93
RUN apk add --no-cache bash age aws-cli curl tini
COPY backup.sh restore.sh entrypoint.sh /usr/local/bin/
RUN chmod +x /usr/local/bin/backup.sh /usr/local/bin/restore.sh /usr/local/bin/entrypoint.sh
ENTRYPOINT ["/sbin/tini", "--", "/usr/local/bin/entrypoint.sh"]
CMD ["cron"]
