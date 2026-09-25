---
description: Lance une étape du plan de construction (ex. /etape 03)
argument-hint: <numéro de l'étape, ex. 03>
---
Lis `docs/prompts/$ARGUMENTS-*.md` (le fichier dont le nom commence par $ARGUMENTS) et
exécute cette étape :
1. Résume l'objectif en 3 lignes et vérifie que les étapes précédentes sont faites
   (sinon, dis ce qui manque et arrête-toi).
2. Propose un plan court (fichiers à créer/modifier). Pour les étapes marquées
   « structurante », demande une relecture à l'agent `architect` avant de coder.
3. Implémente.
4. Lance lint, typecheck et tests des projets touchés ; corrige.
5. Pour un écran : fais vérifier par l'agent `ui-verifier`.
6. Fais relire par l'agent `code-reviewer` et corrige les points bloquants.
7. Termine par la checklist « Terminé quand » du prompt, cochée, et propose un message
   de commit.
