# Étape 10 — Inscription en 6 étapes et génération IA

Écrans `Onb1Metier` à `Onb6Succes` :
- Assistant multi-étapes avec état conservé (reprise possible), validations par étape.
- Catalogue des métiers (données en base ou fichier de config) avec leurs sections par
  défaut.
- Étape Activité : appel à l'API qui enfile un job `ai`. Le worker appelle l'API Claude
  (SDK officiel Anthropic, modèle lu dans ANTHROPIC_MODEL) avec un prompt système par
  métier, sortie JSON conforme au schéma Zod du contenu, validation stricte, jusqu'à 2
  nouvelles tentatives en cas de JSON invalide. Le front suit l'avancement (SSE ou polling)
  et affiche l'aperçu comme dans la maquette.
- Étape Style : modèle, couleur, typographie, logo (upload).
- Étapes Domaine et Formule : voir étapes 11 et 12 (brancher dessus, maquettes Onb4, Onb5).
- Succès : checklist réelle (site publié, domaine, SSL, sitemap).
Aucune clé d'API côté front. Journalise le coût (tokens) par génération.

Terminé quand : un nouvel utilisateur va de l'inscription à un site en ligne sur
sous-domaine, avec des textes générés cohérents avec son métier.
