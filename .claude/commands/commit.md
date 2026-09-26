---
description: Commit propre du travail en cours
---

Vérifie la branche courante. Si c'est `main`, crée d'abord une branche adaptée
(`feat/…`, `fix/…`, `chore/…`, voir `CONTRIBUTING.md`) : on ne committe jamais sur `main`.
Si les changements mélangent plusieurs sujets sans rapport, propose de les répartir sur
plusieurs branches.

Vérifie ensuite `git status` et `git diff`. Regroupe les changements en un ou plusieurs commits
cohérents au format Conventional Commits (en anglais, portée = domaine : leads, sites,
billing…). Ne pousse pas.
