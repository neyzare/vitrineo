---
name: multi-tenant-securite
description: Règles d'isolation des données entre clients et de sécurité. À utiliser pour toute requête en base, tout endpoint, tout job et toute revue de code.
---

# Isolation multi-tenant et sécurité

## Isolation
- Chaque table métier a `siteId` (index composite commençant par `siteId`).
- Le `siteId` vient du contexte authentifié (guard `SiteAccessGuard` qui vérifie que
  l'utilisateur est membre du site), JAMAIS d'un paramètre du body.
- Accès Prisma via des repositories/services qui exigent `siteId` en paramètre.
  Option : extension Prisma client qui refuse `findMany/update/delete` sans `siteId`.
- Endpoints publics des sites (formulaire, analytics) : le site est résolu depuis le
  domaine (Host) côté serveur, jamais depuis un champ envoyé par le navigateur.
- Tests e2e obligatoires : un utilisateur du site A ne peut ni lire ni modifier le site B.

## Sécurité
- Mots de passe : argon2. Sessions/JWT en cookie httpOnly, Secure, SameSite=Lax.
- Formulaires publics : Cloudflare Turnstile + rate limiting + taille max.
- Contenu généré par l'IA ou saisi par le client : validé par Zod, échappé au rendu,
  jamais de HTML brut injecté.
- Endpoint `ask` de Caddy (on-demand TLS) : ne répond 200 que pour un domaine vérifié
  et actif en base.
- RGPD : prospects supprimés après la durée de conservation du site ; export et
  suppression de compte complets ; aucune IP en clair dans les statistiques.
