# Étape 27 - Réglages de l'IA

Le choix du modèle, la résistance aux pannes et le coût de l'IA se règlent par configuration.

- Modèle par défaut `claude-sonnet-5-5` (`ANTHROPIC_MODEL`), et un modèle par tâche :
  `AI_MODEL_SITE`, `AI_MODEL_CITY_PAGES`, `AI_MODEL_REPORT`, `AI_MODEL_REVIEW_REPLY`.
- `AI_FALLBACK_MODEL` : essayé une fois sur panne du modèle (surcharge, 5xx, délai, réseau).
  Le modèle qui a répondu est enregistré avec la génération.
- `AI_EFFORT` (`low`, `medium`, `high`) : profondeur de réflexion du modèle.
- Cache de prompt : la partie stable du prompt de rédaction (règles, exemples) est marquée
  `cache_control` ; les relances d'une même génération et les générations rapprochées la
  relisent à tarif réduit.
- Coût : grille par modèle dans `apps/worker/src/ai/pricing.ts`, lectures et écritures de
  cache comprises. Pas de migration : `inputTokens` reste le total, `costMicroUsd` est exact.

Terminé quand : une panne du modèle principal bascule sur celui de secours, et le coût
journalisé d'une génération tient compte du cache.
