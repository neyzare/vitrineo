---
description: Lance une étape du plan de construction (ex. /etape 03)
argument-hint: <numéro de l'étape, ex. 03>
---
Lis `docs/prompts/$ARGUMENTS-*.md` (le fichier dont le nom commence par $ARGUMENTS) et
exécute cette étape :
1. Résume l'objectif en 3 lignes et vérifie que les étapes précédentes sont faites
   (sinon, dis ce qui manque et arrête-toi).
2. Crée la branche de l'étape depuis `main` à jour : `git switch main && git pull`, puis
   `git switch -c feat/<nom du fichier sans .md>` (ex. `feat/05-prospects`). Si elle existe
   déjà, bascule dessus.
3. Propose un plan court (fichiers à créer/modifier). Pour les étapes marquées
   « structurante », demande une relecture à l'agent `architect` avant de coder.
4. Implémente, en committant par petits blocs cohérents.
5. Lance lint, typecheck et tests des projets touchés ; corrige.
6. Pour un écran : fais vérifier par l'agent `ui-verifier`.
7. Fais relire par l'agent `code-reviewer` et corrige les points bloquants.
8. Termine par la checklist « Terminé quand » du prompt, cochée, puis propose `/pr` pour
   pousser la branche et ouvrir la pull request.
