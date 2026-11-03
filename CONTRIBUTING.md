# Contribuer à Weboria

## Modèle de branches

`main` est protégée : on n'y pousse jamais directement. Tout passe par une branche
courte et une pull request.

| Préfixe     | Usage                                      | Exemple                  |
| ----------- | ------------------------------------------ | ------------------------ |
| `feat/`     | Nouvelle fonctionnalité ou étape du plan   | `feat/05-prospects`      |
| `fix/`      | Correction de bug                          | `fix/leads-pagination`   |
| `refactor/` | Réécriture sans changement de comportement | `refactor/site-renderer` |
| `chore/`    | Outillage, dépendances, configuration      | `chore/github-setup`     |
| `docs/`     | Documentation seule                        | `docs/deploiement`       |
| `test/`     | Ajout ou correction de tests               | `test/leads-isolation`   |
| `ci/`       | Pipelines GitHub Actions                   | `ci/cache-nx`            |
| `hotfix/`   | Correctif urgent de production             | `hotfix/stripe-webhook`  |

Noms en minuscules, mots séparés par des tirets. Pour une étape du plan
(`docs/prompts/NN-*.md`), la branche reprend le nom du fichier : `feat/NN-nom`.

## Cycle de travail

```bash
git switch main && git pull
git switch -c feat/05-prospects
# ... commits ...
git push -u origin feat/05-prospects
# puis ouvrir la PR depuis le lien affiché par git ou depuis github.com
```

1. Une branche = un sujet. Un bug trouvé en route va dans sa propre branche `fix/`.
2. Commits petits et fréquents, au format [Conventional Commits](https://www.conventionalcommits.org/fr/) :
   `type(portée): sujet` en anglais, portée = domaine (`leads`, `sites`, `billing`, `api`, `ui`…).
3. La PR suit le modèle `.github/pull_request_template.md`. Son titre respecte aussi
   Conventional Commits (vérifié par la CI).
4. Fusion en **squash** une fois la CI verte : le titre de la PR devient le commit sur `main`.
   La branche est supprimée automatiquement.
5. Si `main` a avancé : `git rebase origin/main` sur la branche, puis `git push --force-with-lease`.

## Contrôles automatiques

- **CI** (`.github/workflows/ci.yml`) : Prettier, puis lint, typecheck, test et build
  des projets affectés.
- **Titre de PR** (`.github/workflows/pr-title.yml`) : format Conventional Commits.
- **Dependabot** : mises à jour hebdomadaires groupées. Nx et Angular se mettent à jour
  avec `pnpm nx migrate latest`, pas via Dependabot.

## Avant d'ouvrir une PR

```bash
pnpm format
pnpm nx affected -t lint typecheck test
```
