# Étape 08 — Statistiques sans cookies et écran Visibilité (structurante)

- Script de mesure minuscule (< 1 ko) injecté dans les sites : page vue, clic sur appel,
  envoi de formulaire. `navigator.sendBeacon`, pas de cookie, pas d'identifiant.
- `POST /public/collect` : très léger, valide, déduit la source (Google, Maps, réseaux,
  direct) et l'appareil, ville approximative sans stocker l'IP, puis enfile en lot
  (le worker écrit dans AnalyticsEvent partitionné). Rate limiting.
- Worker : agrégation en DailyStat toutes les heures + consolidation nocturne.
- Intégration Google Search Console (OAuth, synchro quotidienne en job) → SearchQueryStat.
- Écran Visibilité selon `AppVisibilite.html`.
- Test de charge simple (autocannon ou k6) sur `/public/collect` : documente le débit.

Terminé quand : naviguer sur un site local fait évoluer l'écran Visibilité après
agrégation, et aucune donnée personnelle n'est stockée.
