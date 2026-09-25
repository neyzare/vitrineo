---
description: Revue complète du travail en cours avant commit
---
Utilise l'agent `code-reviewer` sur le diff courant. Corrige les points bloquants et
importants, relance lint + typecheck + tests des projets affectés
(`pnpm nx affected -t lint typecheck test`), puis propose un message de commit
au format Conventional Commits.
