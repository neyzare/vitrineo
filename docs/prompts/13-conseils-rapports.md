# Étape 13 — Conseils IA et rapport mensuel

- Job mensuel (1er du mois) par site : rassemble les agrégats (DailyStat, SearchQueryStat,
  prospects, avis), appelle Claude avec une sortie JSON validée : résumé, points forts,
  3 conseils (titre, explication, effet attendu, action liée à un écran). Données
  anonymisées : jamais les coordonnées des prospects dans le prompt.
- Enregistre MonthlyReport et Advice ; e-mail selon `EmailRapport.html`.
- Détection ponctuelle (hebdomadaire) : nouvelle recherche fréquente sans section
  correspondante, avis sans réponse, délai de rappel qui se dégrade.
- Écran Conseils IA selon `AppConseils.html` : filtres À faire / Appliqués / Ignorés,
  actions qui mènent au bon écran, historique des rapports.
- Brouillon de réponse à un avis Google (si l'intégration Business Profile est active).

Terminé quand : le job lancé à la main produit un rapport cohérent pour le site du seed,
l'e-mail arrive dans Mailpit et les conseils s'affichent.
