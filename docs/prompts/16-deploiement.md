# Étape 16 — Déploiement et exploitation (structurante)

- Dockerfiles multi-étapes pour api, worker, sites, dashboard (servi statiquement).
- Déploiement Coolify sur Hetzner : services, variables, healthchecks, migrations Prisma
  au déploiement.
- Caddy devant `apps/sites` (on-demand TLS) ; CDN devant les sites (Cloudflare ou Bunny)
  avec purge par API.
- PgBouncer devant PostgreSQL ; sauvegardes automatiques chiffrées vers un stockage
  objet + procédure de restauration testée.
- Sentry (api, worker, dashboard, sites), logs structurés (pino), healthchecks, alertes.
- Stockage S3 Hetzner Object Storage pour les images.
- Document `docs/exploitation.md` : déployer, restaurer, faire tourner une clé, ajouter
  une instance, et quand passer à l'étape de montée en charge suivante.

Terminé quand : la préproduction tourne, un déploiement se fait en une action, et une
restauration de sauvegarde a été testée.
