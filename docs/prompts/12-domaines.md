# Étape 12 — Sous-domaines, domaines personnalisés et HTTPS (structurante)

- Sous-domaine automatique `<slug>.<SITES_BASE_DOMAIN>` à la création du site.
- Recherche et achat de domaine via l'API OVHcloud (disponibilité, prix, commande,
  renouvellement automatique), dans un module `domains` + jobs. Mode « bac à sable »
  en développement (aucun achat réel).
- Connexion d'un domaine existant : instructions DNS affichées, vérification périodique
  par job, statut dans l'interface.
- Endpoint interne `GET /internal/domains/check?domain=` pour Caddy on-demand TLS
  (200 seulement si domaine vérifié et actif).
- `infra/caddy/Caddyfile` : on-demand TLS avec `ask`, reverse proxy vers apps/sites,
  redirection www → apex. Documente le déploiement.
- Écran Onb4Domaine et carte « Nom de domaine » de l'écran Abonnement.

Terminé quand : un domaine connecté obtient automatiquement son certificat en préproduction,
et un domaine non enregistré est refusé par l'endpoint `ask`.
