# Étape 20 - L'IA compose le site

Par défaut, l'IA crée le site : elle analyse l'activité (métier, services, zone, ce qui
distingue l'entreprise) et propose le style, les sections, leur ordre, les dispositions, les
textes et, en Pro ou Premium, les pages si c'est utile.

- Sortie structurée enrichie (`apps/worker/src/ai`) : composition choisie uniquement dans des
  listes fermées (styles, types de section, variantes), validée par Zod comme les textes.
- La formule n'est connue qu'à l'étape 5 : l'IA propose sa structure complète, la version
  définitive est assemblée à la mise en ligne selon la formule (`buildOnboardingContent`).
- Si un modèle a été choisi (étape 21), l'IA garde sa structure et adapte les textes.
- Sans clé, échec ou composition invalide : composition par défaut du métier, site toujours
  correct. Coûts bornés comme aujourd'hui (quotas, journalisation des tokens).
- Aperçu en direct de la composition pendant l'inscription.

Terminé quand : deux entreprises de métiers différents obtiennent des sites de structure et
de style différents, et une réponse invalide de l'IA retombe sur la composition par défaut.
