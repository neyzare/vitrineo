## Objectif

<!-- Ce que change cette PR et pourquoi. Lier l'issue ou l'étape : "Closes #12", "Étape 05". -->

## Changements

-

## Vérifications

- [ ] `pnpm nx affected -t lint typecheck test` passe
- [ ] Isolation multi-tenant : toute requête métier filtre sur `siteId` issu du contexte authentifié
- [ ] Contrats partagés mis à jour dans `libs/shared/types` si un DTO change
- [ ] Écran conforme à la maquette (`design/maquettes/`), si applicable
- [ ] Migration Prisma incluse et réversible, si le schéma change
- [ ] Nouvelles variables d'environnement documentées dans `.env.example`

## Captures

<!-- Pour un écran : avant / après. Sinon supprimer cette section. -->
