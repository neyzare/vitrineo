# Étape 04 — Layout de l'app et écran Accueil

- Layout principal : Sidebar (navigation, badge du nombre de prospects nouveaux, carte de
  formule, utilisateur) + TopBar (recherche, « Voir mon site », notifications), responsive
  (tiroir sur mobile + barre d'onglets en bas comme `MobileAccueil.html`).
- Endpoint `GET /sites/:id/dashboard?period=30d` qui renvoie en une requête : KPIs avec
  variation, série jour par jour (visites, demandes), demandes à traiter, sources, top
  recherches, entonnoir (demandes → rappelés → devis → gagnés), conseil du mois.
  Lecture depuis DailyStat et Lead uniquement (jamais depuis AnalyticsEvent brut).
- Écran Accueil identique à `AppAccueil.html` (graphique ngx-echarts, sélecteur de période).
- États de chargement (squelettes) et état vide (site sans données).

Terminé quand : l'écran correspond à la maquette en desktop et mobile, les données viennent
du seed via l'API, et le bouton « Appeler » ouvre `tel:`.
