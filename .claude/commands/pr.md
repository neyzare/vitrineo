---
description: Pousse la branche courante et prépare sa pull request
---

1. Refuse si la branche courante est `main`.
2. Vérifie que l'arbre de travail est propre (sinon propose `/commit`).
3. `git fetch origin` puis, si `origin/main` a avancé, `git rebase origin/main` ; en cas de
   conflit, arrête-toi et explique.
4. Lance `pnpm exec prettier --check .` et `pnpm nx affected -t lint typecheck test --base=origin/main` ;
   corrige ou signale les échecs avant de pousser.
5. `git push -u origin HEAD` (avec `--force-with-lease` seulement après un rebase).
6. N'utilise pas la CLI `gh`. Donne à l'utilisateur :
   - le lien `https://github.com/neyzare/vitrineo/compare/main...<branche>?expand=1` ;
   - un titre au format Conventional Commits (c'est le futur commit squash sur `main`) ;
   - un corps prêt à coller qui suit `.github/pull_request_template.md`, cases cochées selon
     ce qui a réellement été vérifié, avec `Closes #N` si une issue est liée.
7. Ne fusionne pas : la PR s'ouvre et se fusionne sur github.com.
