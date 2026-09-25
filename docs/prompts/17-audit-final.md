# Étape 17 — Audit final avant les premiers clients

- Agent `code-reviewer` sur l'ensemble des modules sensibles (auth, leads, public,
  billing, domains).
- Agent `test-writer` : couverture des parcours critiques + e2e Playwright du parcours
  complet (inscription → site en ligne → formulaire → prospect → notification).
- Vérification RGPD (checklist), accessibilité (axe) sur les écrans principaux,
  Lighthouse sur les sites.
- Test de charge sur les sites (via le CDN) et sur `/public/collect`.
- Liste priorisée de ce qui reste avant la mise en production.

Terminé quand : aucun point bloquant ouvert et le rapport d'audit est dans `docs/audit.md`.
