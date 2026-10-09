# Étape 24 - Plus de métiers

- Passer de 14 à 45 métiers : 31 nouveaux, répartis dans les catégories existantes
  (bâtiment, beauté, santé, sport, commerce, restauration, services).
- Pour chacun : définition dans `TRADES` (libellé, catégorie, icône, type schema.org,
  mode de contact, déplacement, urgences, galerie, services par défaut) et consignes de
  rédaction de l'IA (`TRADE_BRIEFS`, prudence pour les professions réglementées).
- Banque d'ambiance : 8 photos libres de droits (CC0 ou domaine public) par métier,
  vérifiées une à une (sujet du métier, aucun visage reconnaissable, aucune marque),
  créditées dans `tools/stock/manifest.json` et importées par `pnpm stock:import`.
- L'étape « Métier » de l'inscription reste lisible avec 45 métiers (recherche, catégories).

Terminé quand : chaque nouveau métier se choisit à l'inscription, produit un site cohérent
(sections, textes par défaut) et propose ses 8 photos d'ambiance.
