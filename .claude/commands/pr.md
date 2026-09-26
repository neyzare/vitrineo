---
description: Pousse la branche courante et ouvre (ou met à jour) sa pull request
argument-hint: "[--draft]"
---

1. Refuse si la branche courante est `main`.
2. Vérifie que l'arbre de travail est propre (sinon propose `/commit`).
3. `git fetch origin` puis, si `origin/main` a avancé, `git rebase origin/main` ; en cas de
   conflit, arrête-toi et explique.
4. Lance `pnpm exec prettier --check .` et `pnpm nx affected -t lint typecheck test --base=origin/main` ;
   corrige ou signale les échecs avant de pousser.
5. `git push -u origin HEAD` (avec `--force-with-lease` seulement après un rebase).
6. Si une PR existe déjà (`gh pr view`), affiche son lien. Sinon `gh pr create $ARGUMENTS` avec :
   - un titre au format Conventional Commits (c'est le futur commit squash sur `main`) ;
   - un corps qui suit `.github/pull_request_template.md`, cases cochées selon ce qui a
     réellement été vérifié, avec `Closes #N` si une issue est liée.
7. Ne fusionne pas : donne le lien de la PR et l'état de la CI (`gh pr checks`).
