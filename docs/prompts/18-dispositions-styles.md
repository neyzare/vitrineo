# Étape 18 - Dispositions par section et styles (structurante)

Aujourd'hui tous les sites ont la même mise en page (style « Moderne », une disposition par
section) : seule la couleur change. Cette étape crée le vocabulaire de design dans lequel l'IA
piochera (étape 20) et que l'éditeur avancé exposera (étape 23).

- Maquettes d'abord : nouvelles dispositions et styles « Classique » et « Chaleureux » en HTML
  dans `design/maquettes/` (skill `weboria-design`), validées par l'utilisateur avant le rendu.
- Schéma (`libs/shared/site-schema`) : champ `variant` par type de section (énumération
  fermée, valeur par défaut = disposition actuelle) ; les contenus et versions déjà en base
  restent valides sans migration de données.
- Au moins 3 dispositions pour l'en-tête et les services, 2 pour la galerie, les avis, la zone
  et le contact.
- Rendu (`apps/sites/src/app/sections`) : une disposition par variante, responsive, AA,
  sans requête supplémentaire ; styles « Classique » et « Chaleureux » par variables CSS
  (polices auto-hébergées, arrondis, espacements), retirés de « Bientôt » à l'inscription.
- Lighthouse > 95 et axe sans violation sur chaque disposition.

Terminé quand : chaque disposition et chaque style s'affichent conformes à leur maquette en
ordinateur et mobile, et un site existant s'affiche à l'identique.
