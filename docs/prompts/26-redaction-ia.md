# Étape 26 - Rédaction IA enrichie

L'IA rédige un site complet et mieux écrit : plus de données en entrée, plus de blocs en
sortie, des consignes par métier et des contrôles avant d'accepter une réponse.

- Inscription (étape Activité, bloc repliable facultatif) : année de création, labels et
  certifications déclarés, clientèle, ton. Transmis à l'IA comme données.
- Sortie (`aiCopySchema`) : À propos, atouts, déroulé (selon le métier), FAQ, trois points
  forts de l'en-tête et titres des sections. Facultatifs dans le schéma stocké (générations
  antérieures), exigés par `checkCopy`.
- Prompt (`apps/worker/src/ai`) : partie stable en tête (`stablePrompt` : règles, guide des
  sections, guide de composition, trois exemples), puis partie du site (`tradePrompt` : fiche
  du métier de `trade-briefs.ts`, ton, blocs attendus).
- Contrôles (`copy-quality.ts`), en deux niveaux :
  - bloquants : label, certification, chiffre ou ancienneté absents de la saisie ;
  - qualité : formules creuses, superlatifs, tiret long, emoji, répétitions, SEO, FAQ. Ils
    relancent le modèle, mais la copie est gardée si le dernier appel n'a pas mieux fait.
- Les exemples montrés au modèle passent eux-mêmes les contrôles (test).
- Une rédaction : 6 000 tokens au plus, 90 s par appel.

Terminé quand : un site rédigé par l'IA affiche les nouvelles sections, ne cite aucun fait
absent de la saisie, et une réponse au style imparfait ne fait jamais échouer la génération.
