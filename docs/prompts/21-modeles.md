# Étape 21 - Modèles de sites sur la landing

Un modèle est optionnel : c'est une composition prête (style, sections, ordre, dispositions,
couleur, typographie) avec un contenu d'exemple. Il se choisit uniquement sur la landing.

- Catalogue des modèles dans `libs/shared/site-schema` (identifiant, métiers conseillés,
  composition, contenu d'exemple).
- Sites d'exemple servis par `apps/sites` (ex. `modele-atelier.<SITES_BASE_DOMAIN>`), non
  indexés.
- Page `/modeles` de la landing (statique, sans JavaScript) : galerie filtrable par métier,
  miniatures capturées automatiquement par Playwright (comme la vidéo de démonstration),
  « Voir le modèle » et « Utiliser ce modèle » (`/creer-mon-site?modele=<id>`).
- Le choix est gardé en mémoire jusqu'à la génération : lu à l'inscription, enregistré côté
  serveur dans `Site.onboarding.model`, présélectionné à l'étape Style (le client peut encore
  le retirer), transmis à l'IA (étape 20). Pas de changement de modèle après la mise en ligne.

Terminé quand : un visiteur qui choisit un modèle sur la landing obtient un site construit sur
ce modèle, même après avoir repris son inscription sur un autre appareil.
