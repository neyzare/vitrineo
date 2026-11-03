# Étape 02 — Design system Angular

À partir de `design/maquettes/DesignSystem.html` et de la skill `weboria-design` :
- Configure les tokens Tailwind et les polices (Bricolage Grotesque, Figtree).
- Installe et thème spartan/ui avec ces tokens.
- Crée dans `libs/ui` tous les composants listés dans la skill, standalone, OnPush,
  avec des inputs signal, accessibles.
- Crée une page `/styleguide` dans le dashboard (dev uniquement) qui affiche chaque
  composant dans ses variantes, pour reproduire la planche DesignSystem.
Vérifie `/styleguide` contre la maquette avec `/verifier-ecran DesignSystem <url>`.

Terminé quand : tous les composants existent avec leurs variantes, la page styleguide
correspond à la maquette, et des tests basiques couvrent Button, Toggle et StatusBadge.
