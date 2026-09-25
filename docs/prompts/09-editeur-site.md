# Étape 09 — Éditeur « Mon site »

Écran selon `AppMonSite.html` :
- Liste des sections (réordonnables, activables), panneau identité et coordonnées,
  couleur principale, modèle.
- Aperçu en direct dans une iframe qui charge `apps/sites` en mode prévisualisation
  (jeton signé, contenu brouillon, pas de cache), bascule ordinateur/mobile.
- Édition des textes d'une section et changement de photos (upload vers S3 par URL
  présignée, redimensionnement par un job).
- Brouillon enregistré automatiquement ; « Publier » valide avec Zod, crée une version,
  invalide le cache. Historique des versions avec restauration.
- Badges d'état : en ligne, SSL, dernière publication, modifications non publiées.

Terminé quand : une modification publiée apparaît sur le site client en moins de
quelques secondes, et une version précédente peut être restaurée.
